/**
 * Peso y tendencia (SEG-01, RN-20): media móvil exponencial con α = 0,1 por día;
 * en los días sin pesaje la tendencia se mantiene.
 */
import { sumarDias } from './fechas'

export interface Pesaje {
  fecha: string // AAAA-MM-DD
  kg: number
}

export interface PuntoTendencia {
  fecha: string
  kg?: number
  tendencia: number
}

export const ALFA_DEFECTO = 0.1

/** Serie diaria desde el primer pesaje hasta `hasta` (incluido; por defecto el último pesaje). */
export function serieTendencia(pesajes: Pesaje[], hasta?: string, alfa = ALFA_DEFECTO): PuntoTendencia[] {
  if (pesajes.length === 0) return []
  const porDia = new Map<string, number>()
  for (const p of [...pesajes].sort((a, b) => a.fecha.localeCompare(b.fecha))) porDia.set(p.fecha, p.kg)
  const fechas = [...porDia.keys()]
  const fin = hasta && hasta > fechas[fechas.length - 1] ? hasta : fechas[fechas.length - 1]
  const serie: PuntoTendencia[] = []
  let t = porDia.get(fechas[0])!
  for (let d = fechas[0]; d <= fin; d = sumarDias(d, 1)) {
    const kg = porDia.get(d)
    if (kg !== undefined) t = t + alfa * (kg - t)
    serie.push({ fecha: d, kg, tendencia: t })
  }
  return serie
}

/** Cambio de la tendencia en los últimos 7 días (kg). undefined si hay menos de 8 días de serie. */
export function cambioSemanal(serie: PuntoTendencia[]): number | undefined {
  if (serie.length < 8) return undefined
  return serie[serie.length - 1].tendencia - serie[serie.length - 8].tendencia
}

/** Validación del peso introducido. */
export function validarPeso(kg: number | undefined): string | undefined {
  if (kg === undefined) return 'Indica el peso'
  if (kg < 25 || kg > 350) return 'Peso entre 25 y 350 kg'
  return undefined
}

/** Validación del % de grasa corporal. */
export function validarGrasa(p: number | undefined): string | undefined {
  if (p === undefined) return 'Indica el % de grasa'
  if (p < 3 || p > 70) return 'Grasa entre 3 y 70 %'
  return undefined
}
