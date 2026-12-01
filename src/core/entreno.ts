/**
 * Gasto del entrenamiento y adaptación del objetivo (ENT-01…04, RN-70…77).
 * METs del 2024 Adult Compendium of Physical Activities (Herrmann et al., J Sport Health Sci 2024;
 * https://pacompendium.com), con su código entre paréntesis.
 */
import type { ObjetivoMacros } from './objetivos'

export type TipoSesion = 'futbol' | 'cardio' | 'fuerza'
export type ModalidadFutbol = 'partido' | 'entrenamiento' | 'pachanga'
export type SubtipoCardio = 'correr' | 'caminar' | 'bici' | 'bici_estatica' | 'natacion' | 'eliptica' | 'remo' | 'senderismo'
export type Intensidad = 'suave' | 'moderada' | 'intensa'
export type IntensidadFuerza = 'moderada' | 'pesada' | 'vigorosa'

interface Met {
  met: number
  codigo: string
}

/** RN-71: fútbol. */
export const MET_FUTBOL: Record<ModalidadFutbol, Met & { nombre: string }> = {
  partido: { met: 9.5, codigo: '15605', nombre: 'Partido' },
  entrenamiento: { met: 7.0, codigo: '15610', nombre: 'Entrenamiento' },
  pachanga: { met: 7.0, codigo: '15610', nombre: 'Pachanga' },
}

/** RN-71: fuerza (sesión registrada por duración; el registro por series llega en la entrega 3). */
export const MET_FUERZA: Record<IntensidadFuerza, Met & { nombre: string; descripcion: string }> = {
  moderada: { met: 3.5, codigo: '02054', nombre: 'Moderada', descripcion: 'Varios ejercicios, 8–15 repeticiones' },
  pesada: { met: 5.0, codigo: '02052', nombre: 'Pesada', descripcion: 'Básicos pesados: sentadilla, peso muerto…' },
  vigorosa: { met: 6.0, codigo: '02050', nombre: 'Vigorosa', descripcion: 'Powerlifting o culturismo intenso' },
}

/** Tabla velocidad (km/h) → MET para interpolar. Puntos = centro de cada tramo del Compendium (mph × 1,609). */
type Tabla = [kmh: number, met: number][]

const MPH = 1.609344

/** RN-72: correr por velocidad (Compendium 2024, códigos 12028…12135). */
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

/** Caminar en llano, superficie firme (17151…17231). */
const TABLA_CAMINAR: Tabla = [
  [1.8 * MPH, 2.3], // 17151: < 2 mph
  [2.2 * MPH, 2.8], // 17152
  [2.5 * MPH, 3.0], // 17170
  [3.1 * MPH, 3.8], // 17190
  [3.7 * MPH, 4.8], // 17200
  [4.2 * MPH, 5.5], // 17220
  [4.7 * MPH, 7.0], // 17230
  [5.25 * MPH, 8.5], // 17231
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

/** MET por intensidad cuando no hay distancia (o la actividad no se mide por velocidad). */
export const CARDIO: Record<SubtipoCardio, { nombre: string; conDistancia: boolean; intensidad: Record<Intensidad, Met> }> = {
  correr: {
    nombre: 'Correr',
    conDistancia: true,
    intensidad: { suave: { met: 7.5, codigo: '12020' }, moderada: { met: 9.3, codigo: '12050' }, intensa: { met: 11.0, codigo: '12070' } },
  },
  caminar: {
    nombre: 'Caminar',
    conDistancia: true,
    intensidad: { suave: { met: 3.0, codigo: '17170' }, moderada: { met: 3.8, codigo: '17190' }, intensa: { met: 4.8, codigo: '17200' } },
  },
  bici: {
    nombre: 'Bici',
    conDistancia: true,
    intensidad: { suave: { met: 4.3, codigo: '01015' }, moderada: { met: 7.0, codigo: '01016' }, intensa: { met: 9.0, codigo: '01017' } },
  },
  bici_estatica: {
    nombre: 'Bici estática',
    conDistancia: false,
    intensidad: { suave: { met: 4.0, codigo: '01214' }, moderada: { met: 6.8, codigo: '01200' }, intensa: { met: 9.0, codigo: '01270' } },
  },
  natacion: {
    nombre: 'Natación',
    conDistancia: false,
    intensidad: { suave: { met: 5.8, codigo: '18240' }, moderada: { met: 8.0, codigo: '18290' }, intensa: { met: 9.8, codigo: '18230' } },
  },
  eliptica: {
    nombre: 'Elíptica',
    conDistancia: false,
    intensidad: { suave: { met: 5.0, codigo: '02048' }, moderada: { met: 5.0, codigo: '02048' }, intensa: { met: 9.0, codigo: '02049' } },
  },
  remo: {
    nombre: 'Remo (máquina)',
    conDistancia: false,
    intensidad: { suave: { met: 5.0, codigo: '02071' }, moderada: { met: 7.3, codigo: '02070' }, intensa: { met: 11.0, codigo: '02073' } },
  },
  senderismo: {
    nombre: 'Senderismo',
    conDistancia: false,
    intensidad: { suave: { met: 3.8, codigo: '17081' }, moderada: { met: 5.3, codigo: '17082' }, intensa: { met: 7.0, codigo: '17035' } },
  },
}

const TABLAS_VELOCIDAD: Partial<Record<SubtipoCardio, Tabla>> = { correr: TABLA_CORRER, caminar: TABLA_CAMINAR, bici: TABLA_BICI }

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

/** Datos de una sesión para calcular su MET (sin peso ni fecha). */
export interface DatosSesion {
  tipo: TipoSesion
  minutos: number
  modalidad?: ModalidadFutbol
  subtipo?: SubtipoCardio
  intensidad?: Intensidad | IntensidadFuerza
  distanciaKm?: number
}

export function velocidadKmh(distanciaKm: number | undefined, minutos: number): number | undefined {
  if (!distanciaKm || distanciaKm <= 0 || minutos <= 0) return undefined
  return distanciaKm / (minutos / 60)
}

/** Ritmo en min/km (correr y caminar). */
export function ritmoMinKm(distanciaKm: number | undefined, minutos: number): number | undefined {
  if (!distanciaKm || distanciaKm <= 0 || minutos <= 0) return undefined
  return minutos / distanciaKm
}

/** MET de una sesión (RN-71, RN-72). Si hay distancia en correr, caminar o bici, manda la velocidad. */
export function metDeSesion(s: DatosSesion): number {
  if (s.tipo === 'futbol') return MET_FUTBOL[s.modalidad ?? 'partido'].met
  if (s.tipo === 'fuerza') return MET_FUERZA[(s.intensidad as IntensidadFuerza) ?? 'moderada'].met
  const sub = s.subtipo ?? 'correr'
  const tabla = TABLAS_VELOCIDAD[sub]
  const v = velocidadKmh(s.distanciaKm, s.minutos)
  if (tabla && v !== undefined) return Math.round(interpolar(tabla, v) * 10) / 10
  return CARDIO[sub].intensidad[(s.intensidad as Intensidad) ?? 'moderada'].met
}

/** RN-70: kcal netas = (MET − 1) × peso × horas. */
export function kcalNetas(met: number, pesoKg: number, minutos: number): number {
  return Math.max(0, met - 1) * pesoKg * (minutos / 60)
}

/** ENT-03: carga de la sesión = RPE × minutos (informativa). */
export function cargaSesion(rpe: number | undefined, minutos: number): number | undefined {
  return rpe ? rpe * minutos : undefined
}

export const FACTOR_DEFECTO = 0.75
export const FACTOR_MIN = 0.5
export const FACTOR_MAX = 1

/**
 * RN-74, RN-75, RN-77: objetivo del día con el entrenamiento.
 * Modo entreno: base + kcal netas × factor, todo a los carbohidratos. Modo fijo: la base sin cambios.
 */
export function objetivoConEntreno(base: ObjetivoMacros, kcalNetasDia: number, factor: number, modo: 'fijo' | 'entreno'): ObjetivoMacros & { extra: number } {
  if (modo === 'fijo' || kcalNetasDia <= 0) return { ...base, extra: 0 }
  const f = Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, factor))
  const extra = kcalNetasDia * f
  return { ...base, kcal: base.kcal + extra, carbohidratos: base.carbohidratos + extra / 4, extra }
}

/** Nombre corto de una sesión para listas («Partido · 90 min»). */
export function nombreSesion(s: { tipo: TipoSesion; modalidad?: ModalidadFutbol; subtipo?: string }): string {
  if (s.tipo === 'futbol') return `Fútbol · ${MET_FUTBOL[s.modalidad ?? 'partido'].nombre.toLowerCase()}`
  if (s.tipo === 'fuerza') return 'Fuerza'
  return CARDIO[(s.subtipo as SubtipoCardio) ?? 'correr']?.nombre ?? 'Cardio'
}

export const FUENTE_METS = '2024 Adult Compendium of Physical Activities (Herrmann et al., 2024) · kcal netas = (MET − 1) × peso × horas'
