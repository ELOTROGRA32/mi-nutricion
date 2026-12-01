/**
 * Revisión semanal y recalibración (SEG-06, RN-21…RN-24, RN-76).
 * Gasto real = media de kcal de los días válidos − Δtendencia × 7700 / días (ventana de 14 días).
 * En el modo «según entrenamiento» se calcula la BASE: se resta la media diaria de kcal de entreno contadas.
 * Nunca cambia el objetivo sola: devuelve una propuesta (RN-23).
 */
import { sumarDias } from './fechas'
import { ajusteDiario, KCAL_POR_KG, type ModoEntreno, type ObjetivoMacros, type TipoObjetivo } from './objetivos'
import { serieTendencia, type Pesaje } from './peso'

export const VENTANA_DIAS = 14
export const MIN_DIAS_VALIDOS_7 = 5
export const MIN_PESAJES_14 = 3
export const CAMBIO_MAX_SEMANA = 150

export interface DiaCheckin {
  fecha: string
  kcal: number
  /** Hay al menos una entrada comida ese día. */
  hay: boolean
  incompletoManual?: boolean
  /** kcal de entreno contadas ese día (las que suben el objetivo). */
  kcalEntreno: number
}

export type MotivoInvalido = 'sin registros' | 'marcado incompleto' | 'por debajo del basal' | 'muy por debajo de lo habitual'

export interface DiaValidado extends DiaCheckin {
  valido: boolean
  motivo?: MotivoInvalido
}

export function mediana(xs: number[]): number | undefined {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** RN-24: día no válido si no hay registros, se marcó a mano, < 0,6 × BMR o < 50 % de la mediana de los demás. */
export function validarDias(dias: DiaCheckin[], bmr: number): DiaValidado[] {
  const candidatos = dias.filter((d) => d.hay && !d.incompletoManual && d.kcal >= 0.6 * bmr)
  const med = mediana(candidatos.map((d) => d.kcal))
  return dias.map((d) => {
    let motivo: MotivoInvalido | undefined
    if (!d.hay) motivo = 'sin registros'
    else if (d.incompletoManual) motivo = 'marcado incompleto'
    else if (d.kcal < 0.6 * bmr) motivo = 'por debajo del basal'
    else if (med !== undefined && d.kcal < 0.5 * med) motivo = 'muy por debajo de lo habitual'
    return { ...d, valido: !motivo, ...(motivo ? { motivo } : {}) }
  })
}

export interface ParametrosCheckin {
  /** Último día de la ventana (normalmente ayer). */
  hasta: string
  /** Los 14 días de la ventana (se completan los que falten como «sin registros»). */
  dias: DiaCheckin[]
  pesajes: Pesaje[]
  bmr: number
  modo: ModoEntreno
  tipo: TipoObjetivo
  ritmoPctSemana: number
  /** Objetivo vigente (base si el modo es «según entrenamiento»). */
  objetivoKcal: number
  /** Gasto suavizado de la revisión anterior (o el de la fórmula si no hay). */
  tdeeAnterior?: number
}

export interface ResultadoCheckin {
  desde: string
  hasta: string
  dias: DiaValidado[]
  validos7: number
  validos14: number
  pesajes14: number
  pesoTendencia?: number
  deltaTendenciaKg?: number
  diasDelta?: number
  kcalMedia?: number
  kcalEntrenoMedia: number
  tdeeReal?: number
  tdeeSuavizado?: number
  propuestaKcal?: number
  /** Lo que falta para poder proponer (vacío si hay propuesta). */
  faltan: string[]
  /** La propuesta se ha limitado a ±150 kcal o al basal. */
  limitada?: 'cambio maximo' | 'basal'
}

const redondear10 = (v: number) => Math.round(v / 10) * 10

export function calcularCheckin(p: ParametrosCheckin): ResultadoCheckin {
  const desde = sumarDias(p.hasta, -(VENTANA_DIAS - 1))
  const porFecha = new Map(p.dias.map((d) => [d.fecha, d]))
  const ventana: DiaCheckin[] = []
  for (let f = desde; f <= p.hasta; f = sumarDias(f, 1)) ventana.push(porFecha.get(f) ?? { fecha: f, kcal: 0, hay: false, kcalEntreno: 0 })
  const dias = validarDias(ventana, p.bmr)
  const ult7 = dias.slice(-7)
  const validos7 = ult7.filter((d) => d.valido).length
  const validos = dias.filter((d) => d.valido)
  const pesajes14 = p.pesajes.filter((x) => x.fecha >= desde && x.fecha <= p.hasta).length
  const kcalEntrenoMedia = dias.reduce((s, d) => s + d.kcalEntreno, 0) / dias.length
  const faltan: string[] = []
  if (validos7 < MIN_DIAS_VALIDOS_7) faltan.push(`${validos7} de ${MIN_DIAS_VALIDOS_7} días completos en la última semana`)
  if (pesajes14 < MIN_PESAJES_14) faltan.push(`${pesajes14} de ${MIN_PESAJES_14} pesajes en 14 días`)

  const r: ResultadoCheckin = { desde, hasta: p.hasta, dias, validos7, validos14: validos.length, pesajes14, kcalEntrenoMedia, faltan }
  const serie = serieTendencia(p.pesajes.filter((x) => x.fecha <= p.hasta), p.hasta)
  if (serie.length) {
    const fin = serie[serie.length - 1]
    // Tendencia el día antes de la ventana; si los pesajes empiezan dentro, desde el primero.
    const inicio = serie.find((x) => x.fecha === sumarDias(desde, -1)) ?? serie.find((x) => x.fecha >= desde)
    r.pesoTendencia = fin.tendencia
    if (inicio && inicio.fecha < fin.fecha) {
      r.diasDelta = Math.round((new Date(fin.fecha).getTime() - new Date(inicio.fecha).getTime()) / 86_400_000)
      r.deltaTendenciaKg = fin.tendencia - inicio.tendencia
    }
  }
  if (validos.length) r.kcalMedia = validos.reduce((s, d) => s + d.kcal, 0) / validos.length
  if (faltan.length || r.kcalMedia === undefined || r.deltaTendenciaKg === undefined || !r.diasDelta) {
    if (!faltan.length) faltan.push('pesajes en días distintos para ver la tendencia')
    return r
  }
  const real = r.kcalMedia - (r.deltaTendenciaKg * KCAL_POR_KG) / r.diasDelta
  // RN-76: en el modo entreno, la base sin el gasto del entrenamiento.
  r.tdeeReal = p.modo === 'entreno' ? real - kcalEntrenoMedia : real
  r.tdeeSuavizado = p.tdeeAnterior !== undefined ? 0.5 * p.tdeeAnterior + 0.5 * r.tdeeReal : r.tdeeReal
  let propuesta = r.tdeeSuavizado + ajusteDiario(p.tipo, p.tipo === 'mantener' ? 0 : p.ritmoPctSemana, r.pesoTendencia ?? 70)
  if (Math.abs(propuesta - p.objetivoKcal) > CAMBIO_MAX_SEMANA) {
    propuesta = p.objetivoKcal + Math.sign(propuesta - p.objetivoKcal) * CAMBIO_MAX_SEMANA
    r.limitada = 'cambio maximo'
  }
  if (p.tipo === 'perder' && propuesta < p.bmr) {
    propuesta = Math.max(propuesta, p.bmr)
    r.limitada = 'basal'
  }
  r.propuestaKcal = redondear10(propuesta)
  return r
}

/**
 * Macros de la propuesta: se mantienen la proteína y la grasa; la diferencia de kcal va a los carbohidratos
 * (si bajarían de 50 g, el resto sale de la grasa, sin bajar de 40 g) [DEC].
 */
export function macrosPropuesta(actual: ObjetivoMacros, kcal: number): ObjetivoMacros {
  let carbohidratos = actual.carbohidratos + (kcal - actual.kcal) / 4
  let grasa = actual.grasa
  if (carbohidratos < 50) {
    grasa = Math.max(40, grasa - ((50 - carbohidratos) * 4) / 9)
    carbohidratos = Math.max(0, (kcal - actual.proteina * 4 - grasa * 9) / 4)
  }
  return { kcal, proteina: actual.proteina, grasa, carbohidratos }
}

/** Fecha de la revisión que toca: el último `diaSemana` (0 = domingo) hasta hoy incluido. */
export function ultimoDiaRevision(hoy: string, diaSemana: number): string {
  const d = new Date(hoy + 'T12:00:00').getDay()
  return sumarDias(hoy, -((d - diaSemana + 7) % 7))
}
