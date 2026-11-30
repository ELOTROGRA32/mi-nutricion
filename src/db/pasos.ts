/** Pasos diarios (entrega 11): un registro por día (id = fecha). Borrar es suave y se puede deshacer. */
import { ahoraISO, db, type NutricionDB, type RegistroPasos } from './db'

export const CLAVE_OBJETIVO_PASOS = 'pasos.objetivo'
export const OBJETIVO_PASOS_DEFECTO = 8000

export async function pasosEntre(desde: string, hasta: string, base: NutricionDB = db): Promise<Record<string, number>> {
  const filas = await base.pasos.where('fecha').between(desde, hasta, true, true).toArray()
  const r: Record<string, number> = {}
  for (const f of filas) if (!f.borradoEn) r[f.fecha] = f.pasos
  return r
}

export async function listarPasos(base: NutricionDB = db): Promise<RegistroPasos[]> {
  return (await base.pasos.orderBy('fecha').reverse().toArray()).filter((p) => !p.borradoEn)
}

export async function pasosDelDia(fecha: string, base: NutricionDB = db): Promise<number | undefined> {
  const r = await base.pasos.get(fecha)
  return r && !r.borradoEn ? r.pasos : undefined
}

/** Guarda los pasos del día. Devuelve el valor anterior (undefined si no había) para deshacer. */
export async function registrarPasos(fecha: string, pasos: number, base: NutricionDB = db): Promise<number | undefined> {
  const t = ahoraISO()
  const previo = await base.pasos.get(fecha)
  const anterior = previo && !previo.borradoEn ? previo.pasos : undefined
  if (previo) await base.pasos.update(fecha, { pasos, borradoEn: undefined, actualizadoEn: t })
  else await base.pasos.add({ id: fecha, fecha, pasos, creadoEn: t, actualizadoEn: t })
  return anterior
}

/** Deshace un registrarPasos (vuelve al valor anterior o lo quita). */
export async function deshacerPasos(fecha: string, anterior: number | undefined, base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  if (anterior === undefined) await base.pasos.update(fecha, { borradoEn: t, actualizadoEn: t })
  else await base.pasos.update(fecha, { pasos: anterior, borradoEn: undefined, actualizadoEn: t })
}

export async function eliminarPasos(fecha: string, base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  await base.pasos.update(fecha, { borradoEn: t, actualizadoEn: t })
}
export async function restaurarPasos(fecha: string, base: NutricionDB = db): Promise<void> {
  await base.pasos.update(fecha, { borradoEn: undefined, actualizadoEn: ahoraISO() })
}

export async function objetivoPasos(base: NutricionDB = db): Promise<number> {
  const v = (await base.ajustes.get(CLAVE_OBJETIVO_PASOS))?.valor
  return typeof v === 'number' && v > 0 ? v : OBJETIVO_PASOS_DEFECTO
}
export async function guardarObjetivoPasos(n: number, base: NutricionDB = db): Promise<void> {
  await base.ajustes.put({ clave: CLAVE_OBJETIVO_PASOS, valor: n })
}

export function validarPasos(n: number | undefined): string | undefined {
  if (n === undefined) return 'Indica los pasos'
  if (!Number.isInteger(n) || n < 0 || n > 100000) return 'Pasos entre 0 y 100.000'
  return undefined
}
