/** Sesiones de entrenamiento (ENT-01…04) y preferencia del factor de compensación (RN-74). */
import { FACTOR_DEFECTO, FACTOR_MAX, FACTOR_MIN, kcalNetas, metDeSesion, type DatosSesion } from '../core/entreno'
import { ahoraISO, db, type NutricionDB, type SesionEntreno } from './db'
import { leerPerfil } from './perfil'

const CLAVE_FACTOR = 'entreno.factor'

export async function leerFactor(base: NutricionDB = db): Promise<number> {
  const v = (await base.ajustes.get(CLAVE_FACTOR))?.valor
  return typeof v === 'number' ? v : FACTOR_DEFECTO
}

export async function guardarFactor(factor: number, base: NutricionDB = db): Promise<void> {
  if (factor < FACTOR_MIN || factor > FACTOR_MAX) throw new RangeError('El factor debe estar entre el 50 % y el 100 %')
  await base.ajustes.put({ clave: CLAVE_FACTOR, valor: factor })
}

/** Peso para calcular las kcal de una fecha: el último pesaje hasta ese día o, si no hay, el del perfil. */
export async function pesoParaFecha(fecha: string, base: NutricionDB = db): Promise<number> {
  const pesos = (await base.pesos.where('fecha').belowOrEqual(fecha).toArray()).filter((p) => !p.borradoEn)
  if (pesos.length) return pesos.sort((a, b) => a.fecha.localeCompare(b.fecha))[pesos.length - 1].kg
  return (await leerPerfil(base))?.pesoKg ?? 70
}

export interface NuevaSesion extends DatosSesion {
  fecha: string
  rpe?: number
  notas?: string
}

function calcular(s: NuevaSesion, pesoKg: number) {
  const met = metDeSesion(s)
  return { met, pesoKg, kcalNetas: kcalNetas(met, pesoKg, s.minutos) }
}

function validar(s: NuevaSesion) {
  if (!(s.minutos > 0 && s.minutos <= 600)) throw new RangeError('La duración debe estar entre 1 y 600 minutos')
  if (s.distanciaKm !== undefined && !(s.distanciaKm > 0 && s.distanciaKm < 400)) throw new RangeError('Distancia no válida')
  if (s.rpe !== undefined && !(s.rpe >= 1 && s.rpe <= 10)) throw new RangeError('El esfuerzo va de 1 a 10')
}

/** Quita los campos que no aplican al tipo (p. ej. distancia en fútbol). */
function limpiar(s: NuevaSesion): Omit<SesionEntreno, 'id' | 'met' | 'pesoKg' | 'kcalNetas' | 'creadoEn' | 'actualizadoEn'> {
  return {
    fecha: s.fecha,
    tipo: s.tipo,
    minutos: s.minutos,
    ...(s.tipo === 'futbol' ? { modalidad: s.modalidad ?? 'partido', ...(s.rpe ? { rpe: s.rpe } : {}) } : {}),
    ...(s.tipo === 'cardio' ? { subtipo: s.subtipo ?? 'correr', intensidad: s.intensidad ?? 'moderada', ...(s.distanciaKm ? { distanciaKm: s.distanciaKm } : {}) } : {}),
    ...(s.tipo === 'fuerza' ? { intensidad: s.intensidad ?? 'moderada' } : {}),
    ...(s.notas?.trim() ? { notas: s.notas.trim() } : {}),
  }
}

export async function registrarSesion(s: NuevaSesion, base: NutricionDB = db): Promise<SesionEntreno> {
  validar(s)
  const t = ahoraISO()
  const sesion: SesionEntreno = { id: crypto.randomUUID(), ...limpiar(s), ...calcular(s, await pesoParaFecha(s.fecha, base)), creadoEn: t, actualizadoEn: t }
  await base.entrenos.add(sesion)
  return sesion
}

/** Sustituye los datos de una sesión (recalcula el MET y las kcal con el peso de la nueva fecha). */
export async function actualizarSesion(id: string, s: NuevaSesion, base: NutricionDB = db): Promise<void> {
  validar(s)
  const previa = await base.entrenos.get(id)
  if (!previa) throw new Error('La sesión no existe')
  const nueva: SesionEntreno = { id, ...limpiar(s), ...calcular(s, await pesoParaFecha(s.fecha, base)), creadoEn: previa.creadoEn, actualizadoEn: ahoraISO() }
  await base.entrenos.put(nueva)
}

export async function eliminarSesion(id: string, base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  await base.entrenos.update(id, { borradoEn: t, actualizadoEn: t })
}

export async function restaurarSesion(id: string, base: NutricionDB = db): Promise<void> {
  await base.entrenos.update(id, { borradoEn: undefined, actualizadoEn: ahoraISO() })
}

export async function sesionesEnRango(desde: string, hasta: string, base: NutricionDB = db): Promise<SesionEntreno[]> {
  return (await base.entrenos.where('fecha').between(desde, hasta, true, true).toArray())
    .filter((s) => !s.borradoEn)
    .sort((a, b) => (a.fecha === b.fecha ? a.creadoEn.localeCompare(b.creadoEn) : a.fecha.localeCompare(b.fecha)))
}

export async function sesionesDelDia(fecha: string, base: NutricionDB = db): Promise<SesionEntreno[]> {
  return sesionesEnRango(fecha, fecha, base)
}

/** kcal netas de entrenamiento por día en [desde, hasta]. */
export async function kcalEntrenoPorDia(desde: string, hasta: string, base: NutricionDB = db): Promise<Record<string, number>> {
  const res: Record<string, number> = {}
  for (const s of await sesionesEnRango(desde, hasta, base)) res[s.fecha] = (res[s.fecha] ?? 0) + s.kcalNetas
  return res
}
