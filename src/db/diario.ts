/** Acceso al diario (entradas por día) y hook de consultas en vivo. */
import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { convertirCantidad, escalar } from '../core/nutricion'
import { ahoraISO, db, type Alimento, type Entrada, type NutricionDB } from './db'

/** Ejecuta una consulta de Dexie y la repite automáticamente cuando cambian los datos. */
export function useConsulta<T>(consulta: () => Promise<T>, deps: unknown[]): T | undefined {
  const [valor, setValor] = useState<T>()
  useEffect(() => {
    const sub = liveQuery(consulta).subscribe({ next: setValor, error: (e) => console.error('[diario]', e) })
    return () => sub.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return valor
}

export async function entradasDelDia(fecha: string, base: NutricionDB = db): Promise<Entrada[]> {
  return (await base.entradas.where('fecha').equals(fecha).toArray()).filter((e) => !e.borradoEn)
}

/** kcal consumidas y si hay entradas, por día, en un rango [desde, hasta]. */
export async function kcalPorDia(desde: string, hasta: string, base: NutricionDB = db): Promise<Record<string, { kcal: number; hay: boolean }>> {
  const lista = await base.entradas.where('fecha').between(desde, hasta, true, true).toArray()
  const res: Record<string, { kcal: number; hay: boolean }> = {}
  for (const e of lista) {
    if (e.borradoEn || e.estado !== 'comida') continue
    const r = (res[e.fecha] ??= { kcal: 0, hay: false })
    r.kcal += macrosEntrada(e.nutrientes).kcal
    r.hay = true
  }
  return res
}

// ── Datos de ejemplo (solo para probar «Hoy» hasta la entrega 4) ──────────────
const EJEMPLO = 'ejemplo'

export async function crearEjemplo(fecha: string, base: NutricionDB = db): Promise<number> {
  const elegir = (texto: string) => base.alimentos.where('nombreNormalizado').startsWith(texto).first()
  const items: [string, string, number][] = [
    ['desayuno', 'leche semidesnatada', 250],
    ['desayuno', 'pan integral', 40],
    ['comida', 'pollo pechuga plancha', 150],
    ['comida', 'arroz hervido', 180],
  ]
  const t = ahoraISO()
  let n = 0
  for (const [comidaId, texto, g] of items) {
    const a = await elegir(texto)
    if (!a) continue
    await base.entradas.put({
      id: `${EJEMPLO}-${fecha}-${n}`,
      fecha,
      comidaId,
      tipo: 'alimento',
      alimentoId: a.id,
      nombre: a.nombre,
      cantidad: g,
      unidad: 'g',
      gramos: g,
      nutrientes: escalar(a.nutrientes, g),
      estado: 'comida',
      origen: EJEMPLO,
      orden: n,
      creadoEn: t,
      actualizadoEn: t,
    } satisfies Entrada)
    n++
  }
  return n
}

export async function borrarEjemplos(base: NutricionDB = db): Promise<number> {
  const ids = (await base.entradas.filter((e) => e.origen === EJEMPLO).toArray()).map((e) => e.id)
  await base.entradas.bulkDelete(ids)
  return ids.length
}

// ── Operaciones del diario (entregas 4 y 5) ────────────────────────────────
export interface DatosNuevaEntrada {
  alimento: Alimento
  cantidad: number
  unidad: 'g' | 'ml'
  comidaId: string
  fecha: string
  origen: string
}

/** Gramos y nutrientes de una cantidad, respetando si los datos son por 100 g o por 100 ml. */
export function calcularCantidad(alimento: Alimento, cantidad: number, unidad: 'g' | 'ml') {
  const { gramos, enBase } = convertirCantidad(alimento.base, alimento.densidadGml, cantidad, unidad)
  return { gramos, nutrientes: escalar(alimento.nutrientes, enBase) }
}

/** Añade una entrada con copia de los nutrientes (RN-01, RN-03) y registra el uso (cantidad habitual, RN-43). */
export async function anadirEntrada(d: DatosNuevaEntrada, base: NutricionDB = db): Promise<Entrada> {
  const { gramos, nutrientes } = calcularCantidad(d.alimento, d.cantidad, d.unidad)
  const t = ahoraISO()
  const orden = await base.entradas.where({ fecha: d.fecha, comidaId: d.comidaId }).count()
  const e: Entrada = {
    id: crypto.randomUUID(),
    fecha: d.fecha,
    comidaId: d.comidaId,
    tipo: 'alimento',
    alimentoId: d.alimento.id,
    nombre: d.alimento.nombre,
    cantidad: d.cantidad,
    unidad: d.unidad,
    gramos,
    nutrientes,
    estado: 'comida',
    origen: d.origen,
    orden,
    creadoEn: t,
    actualizadoEn: t,
  }
  await base.transaction('rw', base.entradas, base.usos, async () => {
    await base.entradas.add(e)
    await base.usos.add({ alimentoId: d.alimento.id, comidaId: d.comidaId, fechaHora: t, gramos })
  })
  return e
}

/** Borrado lógico (para poder deshacer). */
export async function eliminarEntrada(id: string, base: NutricionDB = db): Promise<void> {
  await base.entradas.update(id, { borradoEn: ahoraISO() })
}

export async function restaurarEntrada(id: string, base: NutricionDB = db): Promise<void> {
  await base.entradas.update(id, { borradoEn: undefined })
}

/** Cambia la cantidad y/o la comida. Recalcula desde el alimento si existe; si no, escala la copia. */
export async function actualizarEntrada(
  id: string,
  cambios: { cantidad?: number; comidaId?: string },
  base: NutricionDB = db,
): Promise<Entrada | undefined> {
  const e = await base.entradas.get(id)
  if (!e) return undefined
  const cantidad = cambios.cantidad ?? e.cantidad
  const alimento = e.alimentoId ? await base.alimentos.get(e.alimentoId) : undefined
  let gramos = e.gramos
  let nutrientes = e.nutrientes
  if (cambios.cantidad !== undefined && cambios.cantidad !== e.cantidad) {
    if (alimento) {
      ;({ gramos, nutrientes } = calcularCantidad(alimento, cantidad, e.unidad))
    } else {
      const f = cantidad / e.cantidad
      gramos = e.gramos * f
      nutrientes = escalar(e.nutrientes, f * 100)
    }
  }
  const nueva: Entrada = { ...e, cantidad, gramos, nutrientes, comidaId: cambios.comidaId ?? e.comidaId, actualizadoEn: ahoraISO() }
  await base.entradas.put(nueva)
  return nueva
}

/** Cantidad habitual (RN-43): mediana de los últimos 10 usos (de esa comida si hay ≥ 3). */
export async function cantidadHabitual(alimentoId: string, comidaId?: string, base: NutricionDB = db): Promise<number | undefined> {
  const usos = await base.usos.where('[alimentoId+fechaHora]').between([alimentoId, ''], [alimentoId, '\uffff']).reverse().toArray()
  const deComida = comidaId ? usos.filter((u) => u.comidaId === comidaId) : []
  const lista = (deComida.length >= 3 ? deComida : usos).slice(0, 10).map((u) => u.gramos)
  if (lista.length === 0) return undefined
  const o = [...lista].sort((a, b) => a - b)
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}
