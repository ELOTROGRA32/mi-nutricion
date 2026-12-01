/**
 * Fases de objetivo (SEG-07): perder, mantener o ganar, con un resumen al cerrarlas.
 * El resumen se calcula con el diario, los pesajes, los objetivos y los entrenos del periodo.
 */
import { sumarDias } from './fechas'
import { KCAL_POR_KG, type ObjetivoMacros, type TipoObjetivo } from './objetivos'
import { serieTendencia, type Pesaje } from './peso'
import type { DiaValidado } from './recalibracion'

export interface ResumenFase {
  inicio: string
  fin: string
  dias: number
  diasRegistrados: number
  diasValidos: number
  pesoInicio?: number
  pesoFin?: number
  /** Cambio de la tendencia (kg) y ritmo medio por semana. */
  cambioKg?: number
  kgPorSemana?: number
  medias?: ObjetivoMacros
  objetivoMedio?: ObjetivoMacros
  /** % de días válidos con kcal dentro de ±10 % del objetivo. */
  pctEnObjetivo?: number
  tdeeReal?: number
  top: { nombre: string; veces: number; kcal: number }[]
  entrenos: { sesiones: number; kcal: number }
}

export interface DatosResumen {
  inicio: string
  fin: string
  dias: (DiaValidado & { proteina: number; carbohidratos: number; grasa: number })[]
  pesajes: Pesaje[]
  /** Objetivo de cada fecha (base + entreno si corresponde). */
  objetivoDe: (fecha: string) => ObjetivoMacros | undefined
  entradas: { nombre: string; kcal: number }[]
  entrenos: { kcal: number }[]
  /** Media diaria de kcal de entreno contadas (para el gasto real en modo entreno). */
  restarEntreno?: number
}

const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined)

export function resumenFase(d: DatosResumen): ResumenFase {
  const totalDias = Math.round((new Date(d.fin).getTime() - new Date(d.inicio).getTime()) / 86_400_000) + 1
  const validos = d.dias.filter((x) => x.valido)
  const r: ResumenFase = {
    inicio: d.inicio,
    fin: d.fin,
    dias: totalDias,
    diasRegistrados: d.dias.filter((x) => x.hay).length,
    diasValidos: validos.length,
    top: [],
    entrenos: { sesiones: d.entrenos.length, kcal: d.entrenos.reduce((s, e) => s + e.kcal, 0) },
  }
  const enFase = d.pesajes.filter((p) => p.fecha >= d.inicio && p.fecha <= d.fin).sort((a, b) => a.fecha.localeCompare(b.fecha))
  if (enFase.length) {
    r.pesoInicio = enFase[0].kg
    r.pesoFin = enFase[enFase.length - 1].kg
    const serie = serieTendencia(d.pesajes.filter((p) => p.fecha <= d.fin), d.fin)
    const ini = serie.find((x) => x.fecha === sumarDias(d.inicio, -1)) ?? serie.find((x) => x.fecha >= d.inicio)
    const fin = serie[serie.length - 1]
    if (ini && fin && ini.fecha < fin.fecha) {
      r.cambioKg = fin.tendencia - ini.tendencia
      const dias = Math.round((new Date(fin.fecha).getTime() - new Date(ini.fecha).getTime()) / 86_400_000)
      r.kgPorSemana = (r.cambioKg / dias) * 7
    }
  }
  if (validos.length) {
    r.medias = {
      kcal: media(validos.map((x) => x.kcal))!,
      proteina: media(validos.map((x) => x.proteina))!,
      carbohidratos: media(validos.map((x) => x.carbohidratos))!,
      grasa: media(validos.map((x) => x.grasa))!,
    }
    const objs = validos.map((x) => ({ x, o: d.objetivoDe(x.fecha) })).filter((y) => y.o)
    if (objs.length) {
      r.objetivoMedio = {
        kcal: media(objs.map((y) => y.o!.kcal))!,
        proteina: media(objs.map((y) => y.o!.proteina))!,
        carbohidratos: media(objs.map((y) => y.o!.carbohidratos))!,
        grasa: media(objs.map((y) => y.o!.grasa))!,
      }
      r.pctEnObjetivo = (objs.filter((y) => Math.abs(y.x.kcal - y.o!.kcal) <= 0.1 * y.o!.kcal).length / objs.length) * 100
    }
    if (r.cambioKg !== undefined && r.kgPorSemana !== undefined) {
      r.tdeeReal = r.medias.kcal - (r.kgPorSemana * KCAL_POR_KG) / 7 - (d.restarEntreno ?? 0)
    }
  }
  const porNombre = new Map<string, { nombre: string; veces: number; kcal: number }>()
  for (const e of d.entradas) {
    const k = e.nombre.trim().toLowerCase()
    const v = porNombre.get(k) ?? { nombre: e.nombre.trim(), veces: 0, kcal: 0 }
    v.veces++
    v.kcal += e.kcal
    porNombre.set(k, v)
  }
  r.top = [...porNombre.values()].sort((a, b) => b.kcal - a.kcal).slice(0, 10)
  return r
}

export const NOMBRE_TIPO: Record<TipoObjetivo, string> = { perder: 'Perder grasa', mantener: 'Mantener', ganar: 'Ganar músculo' }
