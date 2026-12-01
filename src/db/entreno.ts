/**
 * Sesiones de entrenamiento (D16: partido, correr, bici y Speediance) y prudencia de la estimación.
 * Las kcal que cuentan son las escritas a mano o, si no, la estimación prudente guardada.
 */
import { ACTIVIDADES, FACTOR_DEFECTO, FACTOR_MAX, FACTOR_MIN, kcalNetas, kcalPrudentes, metDe, type ActividadId } from '../core/entreno'
import { ahoraISO, db, type NutricionDB, type SesionEntreno } from './db'
import { leerPerfil } from './perfil'

const CLAVE_FACTOR = 'entreno.factor'

export async function leerFactor(base: NutricionDB = db): Promise<number> {
  const v = (await base.ajustes.get(CLAVE_FACTOR))?.valor
  return typeof v === 'number' ? v : FACTOR_DEFECTO
}

export async function guardarFactor(factor: number, base: NutricionDB = db): Promise<void> {
  if (factor < FACTOR_MIN || factor > FACTOR_MAX) throw new RangeError('Debe estar entre el 50 % y el 100 %')
  await base.ajustes.put({ clave: CLAVE_FACTOR, valor: factor })
}

/** Peso para calcular las kcal de una fecha: el último pesaje hasta ese día o, si no hay, el del perfil. */
export async function pesoParaFecha(fecha: string, base: NutricionDB = db): Promise<number> {
  const pesos = (await base.pesos.where('fecha').belowOrEqual(fecha).toArray()).filter((p) => !p.borradoEn)
  if (pesos.length) return pesos.sort((a, b) => a.fecha.localeCompare(b.fecha))[pesos.length - 1].kg
  return (await leerPerfil(base))?.pesoKg ?? 70
}

/** kcal que cuentan para el objetivo: las manuales, si no la estimación prudente (las de la v0.12.0, al 75 %). */
export function kcalContadas(s: Pick<SesionEntreno, 'kcalManual' | 'kcalEstimadas' | 'kcalNetas'>): number {
  return s.kcalManual ?? s.kcalEstimadas ?? kcalPrudentes(s.kcalNetas, FACTOR_DEFECTO)
}

export interface NuevaSesion {
  fecha: string
  actividad: ActividadId
  minutos: number
  distanciaKm?: number
  /** kcal a mano (undefined = usar la estimación). */
  kcalManual?: number
  notas?: string
}

/** Estimación de una sesión antes de guardarla (para mostrarla en vivo). */
export function estimar(actividad: ActividadId, minutos: number, distanciaKm: number | undefined, pesoKg: number, factor: number) {
  const met = metDe(actividad, minutos, ACTIVIDADES[actividad].conDistancia ? distanciaKm : undefined)
  const netas = kcalNetas(met, pesoKg, minutos)
  return { met, netas, prudentes: kcalPrudentes(netas, factor) }
}

function validar(s: NuevaSesion) {
  if (!(s.minutos > 0 && s.minutos <= 600)) throw new RangeError('La duración debe estar entre 1 y 600 minutos')
  if (s.distanciaKm !== undefined && !(s.distanciaKm > 0 && s.distanciaKm < 400)) throw new RangeError('Distancia no válida')
  if (s.kcalManual !== undefined && !(s.kcalManual >= 0 && s.kcalManual <= 5000)) throw new RangeError('Las kcal deben estar entre 0 y 5000')
}

async function construir(s: NuevaSesion, base: NutricionDB) {
  const peso = await pesoParaFecha(s.fecha, base)
  const { met, netas, prudentes } = estimar(s.actividad, s.minutos, s.distanciaKm, peso, await leerFactor(base))
  const forma = s.actividad === 'partido' ? { tipo: 'futbol' as const, modalidad: 'partido' as const } : s.actividad === 'speediance' ? { tipo: 'fuerza' as const, subtipo: 'speediance' } : { tipo: 'cardio' as const, subtipo: s.actividad }
  return {
    fecha: s.fecha,
    ...forma,
    minutos: s.minutos,
    ...(ACTIVIDADES[s.actividad].conDistancia && s.distanciaKm ? { distanciaKm: s.distanciaKm } : {}),
    met,
    pesoKg: peso,
    kcalNetas: netas,
    kcalEstimadas: prudentes,
    ...(s.kcalManual !== undefined ? { kcalManual: Math.round(s.kcalManual) } : {}),
    ...(s.notas?.trim() ? { notas: s.notas.trim() } : {}),
  }
}

export async function registrarSesion(s: NuevaSesion, base: NutricionDB = db): Promise<SesionEntreno> {
  validar(s)
  const t = ahoraISO()
  const sesion: SesionEntreno = { id: crypto.randomUUID(), ...(await construir(s, base)), creadoEn: t, actualizadoEn: t }
  await base.entrenos.add(sesion)
  return sesion
}

/** Sustituye los datos de una sesión (recalcula la estimación con el peso de su fecha). */
export async function actualizarSesion(id: string, s: NuevaSesion, base: NutricionDB = db): Promise<void> {
  validar(s)
  const previa = await base.entrenos.get(id)
  if (!previa) throw new Error('La sesión no existe')
  await base.entrenos.put({ id, ...(await construir(s, base)), creadoEn: previa.creadoEn, actualizadoEn: ahoraISO() })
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

/** kcal de entrenamiento que cuentan, por día, en [desde, hasta]. */
export async function kcalEntrenoPorDia(desde: string, hasta: string, base: NutricionDB = db): Promise<Record<string, number>> {
  const res: Record<string, number> = {}
  for (const s of await sesionesEnRango(desde, hasta, base)) res[s.fecha] = (res[s.fecha] ?? 0) + kcalContadas(s)
  return res
}
