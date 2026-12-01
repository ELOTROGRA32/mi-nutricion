/**
 * Gasto del entrenamiento y adaptación del objetivo (ENT-02/03/04 simplificados por D16, RN-70…77).
 *
 * D16 (petición del usuario, 2026-12-01): solo cuatro actividades (partido de fútbol, correr, bici y
 * entrenamiento con Speediance), sin intensidades ni series. La app propone una estimación **prudente**
 * (cuenta de menos para no romper el déficit) y el usuario puede escribir sus kcal a mano.
 *
 * METs del 2024 Adult Compendium of Physical Activities (Herrmann et al., J Sport Health Sci 2024;
 * https://pacompendium.com), con su código entre paréntesis.
 */
import type { ObjetivoMacros } from './objetivos'

export type ActividadId = 'partido' | 'correr' | 'bici' | 'speediance'

export interface Actividad {
  id: ActividadId
  nombre: string
  icono: string
  /** MET sin distancia (o siempre, si la actividad no usa la velocidad). */
  met: number
  codigo: string
  conDistancia: boolean
  minutosDefecto: number
  explicacion: string
}

export const ACTIVIDADES: Record<ActividadId, Actividad> = {
  partido: { id: 'partido', nombre: 'Partido de fútbol', icono: '⚽', met: 9.5, codigo: '15605', conDistancia: false, minutosDefecto: 90, explicacion: 'Fútbol competitivo (minutos jugados)' },
  correr: { id: 'correr', nombre: 'Correr', icono: '🏃', met: 7.5, codigo: '12020', conDistancia: true, minutosDefecto: 45, explicacion: 'Sin distancia: trote a ritmo propio. Con distancia: según tu velocidad' },
  bici: { id: 'bici', nombre: 'Bici', icono: '🚴', met: 5.8, codigo: '01019', conDistancia: true, minutosDefecto: 60, explicacion: 'Sin distancia: paseo a unos 15 km/h. Con distancia: según tu velocidad' },
  speediance: { id: 'speediance', nombre: 'Speediance', icono: '🏋️', met: 3.5, codigo: '02054', conDistancia: false, minutosDefecto: 45, explicacion: 'Entrenamiento de fuerza con máquina: varios ejercicios, 8–15 repeticiones' },
}

export const ORDEN_ACTIVIDADES: ActividadId[] = ['partido', 'correr', 'bici', 'speediance']

/** Tabla velocidad (km/h) → MET para interpolar. Puntos = centro de cada tramo del Compendium (mph × 1,609). */
type Tabla = [kmh: number, met: number][]
const MPH = 1.609344

/** Correr por velocidad (Compendium 2024, códigos 12028…12132). */
const TABLA_CORRER: Tabla = [
  [4.1 * MPH, 6.5], // 12028: 4–4,2 mph
  [4.55 * MPH, 7.8], // 12029
  [5.1 * MPH, 8.5], // 12030
  [5.65 * MPH, 9.0], // 12045
  [6.15 * MPH, 9.3], // 12050
  [6.7 * MPH, 10.5], // 12060
  [7.0 * MPH, 11.0], // 12070
  [7.5 * MPH, 11.8], // 12080
  [8.0 * MPH, 12.0], // 12090
  [8.6 * MPH, 12.5], // 12100
  [9.0 * MPH, 13.0], // 12110
  [10.0 * MPH, 14.8], // 12120
  [11.0 * MPH, 16.8], // 12130
  [12.0 * MPH, 18.5], // 12132
]

/** Bici por velocidad (01018…01060). */
const TABLA_BICI: Tabla = [
  [5.5 * MPH, 3.5], // 01018
  [9.4 * MPH, 5.8], // 01019
  [10.95 * MPH, 6.8], // 01020
  [12.95 * MPH, 8.0], // 01030
  [14.95 * MPH, 10.0], // 01040
  [17.5 * MPH, 12.0], // 01050
  [20.5 * MPH, 16.8], // 01060
]

const TABLAS: Partial<Record<ActividadId, Tabla>> = { correr: TABLA_CORRER, bici: TABLA_BICI }

/** Interpolación lineal; fuera de la tabla se queda en el extremo. */
export function interpolar(tabla: Tabla, x: number): number {
  if (x <= tabla[0][0]) return tabla[0][1]
  const ultimo = tabla[tabla.length - 1]
  if (x >= ultimo[0]) return ultimo[1]
  for (let i = 1; i < tabla.length; i++) {
    const [x1, y1] = tabla[i]
    if (x <= x1) {
      const [x0, y0] = tabla[i - 1]
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
  }
  return ultimo[1]
}

export function velocidadKmh(distanciaKm: number | undefined, minutos: number): number | undefined {
  if (!distanciaKm || distanciaKm <= 0 || minutos <= 0) return undefined
  return distanciaKm / (minutos / 60)
}

/** Ritmo en min/km. */
export function ritmoMinKm(distanciaKm: number | undefined, minutos: number): number | undefined {
  if (!distanciaKm || distanciaKm <= 0 || minutos <= 0) return undefined
  return minutos / distanciaKm
}

/** MET de una sesión. En correr y bici con distancia, manda la velocidad (RN-72). */
export function metDe(actividad: ActividadId, minutos: number, distanciaKm?: number): number {
  const tabla = TABLAS[actividad]
  const v = velocidadKmh(distanciaKm, minutos)
  if (tabla && v !== undefined) return Math.round(interpolar(tabla, v) * 10) / 10
  return ACTIVIDADES[actividad].met
}

/** RN-70: kcal netas = (MET − 1) × peso × horas. */
export function kcalNetas(met: number, pesoKg: number, minutos: number): number {
  return Math.max(0, met - 1) * pesoKg * (minutos / 60)
}

/** Parte del gasto calculado que se cuenta (D16: estimación prudente). */
export const FACTOR_DEFECTO = 0.75
export const FACTOR_MIN = 0.5
export const FACTOR_MAX = 1

/** Estimación prudente: kcal netas × factor, redondeada **hacia abajo** a múltiplos de 5. */
export function kcalPrudentes(netas: number, factor: number): number {
  const f = Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, factor))
  return Math.floor((netas * f) / 5) * 5
}

/**
 * RN-74 (D16), RN-75, RN-77: objetivo del día con el entrenamiento.
 * Modo entreno: base + kcal del entreno (ya prudentes o puestas a mano), todo a carbohidratos.
 * Modo fijo: la base sin cambios (el gasto es informativo).
 */
export function objetivoConEntreno(base: ObjetivoMacros, kcalEntreno: number, modo: 'fijo' | 'entreno'): ObjetivoMacros & { extra: number } {
  if (modo === 'fijo' || kcalEntreno <= 0) return { ...base, extra: 0 }
  return { ...base, kcal: base.kcal + kcalEntreno, carbohidratos: base.carbohidratos + kcalEntreno / 4, extra: kcalEntreno }
}

/** Actividad de una sesión guardada (también las de la v0.12.0, con el modelo anterior). */
export function actividadDe(s: { tipo: string; subtipo?: string; modalidad?: string }): ActividadId | undefined {
  if (s.tipo === 'futbol') return 'partido'
  if (s.tipo === 'fuerza') return 'speediance'
  if (s.subtipo === 'correr' || s.subtipo === 'bici') return s.subtipo
  return undefined
}

/** Nombre para listas. Las sesiones antiguas de otros tipos conservan un nombre genérico. */
export function nombreSesion(s: { tipo: string; subtipo?: string; modalidad?: string }): string {
  const a = actividadDe(s)
  if (s.tipo === 'futbol' && s.modalidad && s.modalidad !== 'partido') return `Fútbol (${s.modalidad})`
  if (s.tipo === 'fuerza' && s.subtipo !== 'speediance') return 'Fuerza'
  return a ? ACTIVIDADES[a].nombre : 'Cardio'
}

export const FUENTE_METS = 'METs del 2024 Adult Compendium of Physical Activities · kcal = (MET − 1) × peso × horas × prudencia'
