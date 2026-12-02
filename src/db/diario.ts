/** Acceso al diario (entradas por día) y hook de consultas en vivo. */
import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { sumarDias } from '../core/fechas'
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
  /** En el plan (fase 3): no suma ni cuenta como uso hasta marcarla como comida. */
  plan?: boolean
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
    estado: d.plan ? 'planificada' : 'comida',
    origen: d.origen,
    orden,
    creadoEn: t,
    actualizadoEn: t,
  }
  await base.transaction('rw', base.entradas, base.usos, async () => {
    await base.entradas.add(e)
    if (!d.plan) await base.usos.add({ alimentoId: d.alimento.id, comidaId: d.comidaId, fechaHora: t, gramos })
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

// ── Entrega 5: duplicar, copiar, mover, vaciar, pegar día ──────────────────
export interface Destino {
  fecha: string
  comidaId: string
  /** Añadir al plan de ese día (comidas planificadas, fase 3) en vez de al diario. */
  plan?: boolean
}

async function siguienteOrden(d: Destino, base: NutricionDB): Promise<number> {
  return base.entradas.where({ fecha: d.fecha, comidaId: d.comidaId }).count()
}

/** Copia entradas a otro día/comida (copia de nutrientes; nuevas ids). Devuelve las ids nuevas. */
export async function copiarEntradas(ids: string[], destino: Destino | ((e: Entrada) => Destino), origen = 'copia', base: NutricionDB = db): Promise<string[]> {
  const t = ahoraISO()
  const nuevas: string[] = []
  await base.transaction('rw', base.entradas, async () => {
    const lista = (await base.entradas.bulkGet(ids)).filter((e): e is Entrada => !!e && !e.borradoEn)
    for (const e of lista) {
      const d = typeof destino === 'function' ? destino(e) : destino
      const id = crypto.randomUUID()
      await base.entradas.add({ ...e, id, fecha: d.fecha, comidaId: d.comidaId, estado: e.estado, origen, orden: await siguienteOrden(d, base), creadoEn: t, actualizadoEn: t, borradoEn: undefined })
      nuevas.push(id)
    }
  })
  return nuevas
}

export async function duplicarEntrada(id: string, base: NutricionDB = db): Promise<string | undefined> {
  const e = await base.entradas.get(id)
  if (!e) return undefined
  const [nueva] = await copiarEntradas([id], { fecha: e.fecha, comidaId: e.comidaId }, 'duplicado', base)
  return nueva
}

/** Mueve entradas; devuelve sus posiciones anteriores para poder deshacer. */
export async function moverEntradas(ids: string[], destino: Destino, base: NutricionDB = db): Promise<{ id: string; fecha: string; comidaId: string }[]> {
  const previas: { id: string; fecha: string; comidaId: string }[] = []
  await base.transaction('rw', base.entradas, async () => {
    for (const id of ids) {
      const e = await base.entradas.get(id)
      if (!e) continue
      previas.push({ id, fecha: e.fecha, comidaId: e.comidaId })
      await base.entradas.update(id, { fecha: destino.fecha, comidaId: destino.comidaId, orden: await siguienteOrden(destino, base), actualizadoEn: ahoraISO() })
    }
  })
  return previas
}

export async function devolverEntradas(previas: { id: string; fecha: string; comidaId: string }[], base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.entradas, async () => {
    for (const p of previas) await base.entradas.update(p.id, { fecha: p.fecha, comidaId: p.comidaId })
  })
}

export async function eliminarEntradas(ids: string[], base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  await base.transaction('rw', base.entradas, async () => {
    for (const id of ids) await base.entradas.update(id, { borradoEn: t })
  })
}

export async function restaurarEntradas(ids: string[], base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.entradas, async () => {
    for (const id of ids) await base.entradas.update(id, { borradoEn: undefined })
  })
}

/** Ids de las entradas (comidas, no planificadas) de un día o de una comida de ese día. */
export async function idsDe(fecha: string, comidaId?: string, base: NutricionDB = db): Promise<string[]> {
  return (await entradasDelDia(fecha, base)).filter((e) => e.estado === 'comida' && (!comidaId || e.comidaId === comidaId)).sort((a, b) => a.orden - b.orden).map((e) => e.id)
}

/** «Repetir de ayer»: copia la misma comida del día anterior. Devuelve las ids nuevas (vacío si ayer no había nada). */
export async function repetirComidaDeAyer(fecha: string, comidaId: string, base: NutricionDB = db): Promise<string[]> {
  const ayer = sumarDias(fecha, -1)
  const ids = await idsDe(ayer, comidaId, base)
  return copiarEntradas(ids, { fecha, comidaId }, 'repetir', base)
}

/** Pegar un día sobre otro: añadir o sustituir. Devuelve lo necesario para deshacer. */
export async function pegarDia(origen: string, destino: string, modo: 'anadir' | 'sustituir', base: NutricionDB = db): Promise<{ nuevas: string[]; borradas: string[] }> {
  const borradas = modo === 'sustituir' ? await idsDe(destino, undefined, base) : []
  if (borradas.length) await eliminarEntradas(borradas, base)
  const nuevas = await copiarEntradas(await idsDe(origen, undefined, base), (e) => ({ fecha: destino, comidaId: e.comidaId }), 'copia', base)
  return { nuevas, borradas }
}

// ── Portapapeles de día (persistente) ──
const CLAVE_PORTAPAPELES = 'portapapeles.dia'
export async function copiarDiaAlPortapapeles(fecha: string, base: NutricionDB = db): Promise<number> {
  const n = (await idsDe(fecha, undefined, base)).length
  await base.ajustes.put({ clave: CLAVE_PORTAPAPELES, valor: fecha })
  return n
}
export async function leerPortapapeles(base: NutricionDB = db): Promise<string | undefined> {
  return (await base.ajustes.get(CLAVE_PORTAPAPELES))?.valor as string | undefined
}

// ── Registro rápido (ALI-07) ──
export interface DatosManual {
  nombre?: string
  kcal?: number
  proteina?: number
  carbohidratos?: number
  grasa?: number
  fibra?: number
}

/** kcal a partir de los macros si faltan (RN-07). Devuelve undefined si no hay ni kcal ni macros. */
export function kcalManual(d: DatosManual): number | undefined {
  if (d.kcal !== undefined) return d.kcal
  if (d.proteina === undefined && d.carbohidratos === undefined && d.grasa === undefined) return undefined
  return (d.proteina ?? 0) * 4 + (d.carbohidratos ?? 0) * 4 + (d.grasa ?? 0) * 9 + (d.fibra ?? 0) * 2
}

export async function anadirManual(d: DatosManual, destino: Destino, base: NutricionDB = db): Promise<Entrada> {
  const kcal = kcalManual(d)
  if (kcal === undefined || kcal < 0) throw new Error('Indica las kcal o algún macro')
  const t = ahoraISO()
  const e: Entrada = {
    id: crypto.randomUUID(),
    fecha: destino.fecha,
    comidaId: destino.comidaId,
    tipo: 'manual',
    nombre: d.nombre?.trim() || 'Registro rápido',
    cantidad: 1,
    unidad: 'g',
    gramos: 0,
    nutrientes: {
      kcal,
      proteina: d.proteina ?? 0,
      grasa: d.grasa ?? 0,
      // En el registro rápido el usuario da carbohidratos totales: se guardan como disponibles + fibra.
      carbohidratosDisponibles: Math.max(0, (d.carbohidratos ?? 0) - (d.fibra ?? 0)),
      ...(d.fibra !== undefined ? { fibra: d.fibra } : {}),
    },
    estado: destino.plan ? 'planificada' : 'comida',
    origen: 'manual',
    orden: await siguienteOrden(destino, base),
    creadoEn: t,
    actualizadoEn: t,
  }
  await base.entradas.add(e)
  return e
}

/** Totales por día (kcal y macros) de las entradas comidas, para las gráficas de Progreso. */
export async function totalesPorDia(desde: string, hasta: string, base: NutricionDB = db): Promise<Record<string, { kcal: number; proteina: number; carbohidratos: number; grasa: number }>> {
  const lista = await base.entradas.where('fecha').between(desde, hasta, true, true).toArray()
  const res: Record<string, { kcal: number; proteina: number; carbohidratos: number; grasa: number }> = {}
  for (const e of lista) {
    if (e.borradoEn || e.estado !== 'comida') continue
    const m = macrosEntrada(e.nutrientes)
    const r = (res[e.fecha] ??= { kcal: 0, proteina: 0, carbohidratos: 0, grasa: 0 })
    r.kcal += m.kcal
    r.proteina += m.proteina
    r.carbohidratos += m.carbohidratos
    r.grasa += m.grasa
  }
  return res
}
