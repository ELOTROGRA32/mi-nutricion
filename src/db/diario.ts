/** Acceso al diario (entradas por día) y hook de consultas en vivo. */
import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { escalar } from '../core/nutricion'
import { ahoraISO, db, type Entrada, type NutricionDB } from './db'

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
