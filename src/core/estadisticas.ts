/**
 * Estadísticas por periodo (SEG-05) y rachas (SEG-08, RN-25). Funciones puras sobre los totales diarios.
 * - Las medias excluyen los días sin registro, los marcados como incompletos y hoy (está en curso).
 * - Día registrado: ≥ 1 entrada y no marcado como incompleto.
 * - Día en objetivo: kcal dentro de ±10 % (RN-18) y proteína ≥ 90 % del objetivo.
 * Sin mensajes negativos: una racha rota no se menciona, solo la actual y la mejor.
 */
import type { ObjetivoMacros } from './objetivos'

export interface DiaEstadistica {
  fecha: string
  hay: boolean
  incompleto?: boolean
  kcal: number
  proteina: number
  carbohidratos: number
  grasa: number
  fibra: number
  kcalEntreno: number
  sesiones: number
  /** Objetivo de ese día (con el extra de entreno si corresponde). */
  objetivo?: ObjetivoMacros & { fibra?: number }
}

export type Medias = ObjetivoMacros & { fibra: number }

export const registrado = (d: Pick<DiaEstadistica, 'hay' | 'incompleto'>) => d.hay && !d.incompleto

export function enRangoKcal(d: Pick<DiaEstadistica, 'kcal' | 'objetivo'>): boolean {
  return !!d.objetivo && Math.abs(d.kcal - d.objetivo.kcal) <= 0.1 * d.objetivo.kcal
}

export function enObjetivo(d: DiaEstadistica): boolean {
  return registrado(d) && enRangoKcal(d) && !!d.objetivo && d.proteina >= 0.9 * d.objetivo.proteina
}

export interface ResumenPeriodo {
  dias: number
  /** Días que cuentan (sin hoy, que está en curso). */
  diasCerrados: number
  diasRegistrados: number
  diasEnRango: number
  diasEnObjetivo: number
  medias?: Medias
  objetivoMedio?: Medias
  entreno: { sesiones: number; kcal: number; dias: number }
  semanas: { desde: string; dias: number; kcal?: number; objetivo?: number }[]
}

function mediaDe(lista: DiaEstadistica[], f: (d: DiaEstadistica) => number | undefined): number | undefined {
  const v = lista.map(f).filter((x): x is number => x !== undefined)
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : undefined
}

function medias(lista: DiaEstadistica[]): Medias | undefined {
  if (!lista.length) return undefined
  return { kcal: mediaDe(lista, (d) => d.kcal)!, proteina: mediaDe(lista, (d) => d.proteina)!, carbohidratos: mediaDe(lista, (d) => d.carbohidratos)!, grasa: mediaDe(lista, (d) => d.grasa)!, fibra: mediaDe(lista, (d) => d.fibra)! }
}

/** Resumen de un periodo. `dias` en orden cronológico; el último puede ser hoy. */
export function resumirPeriodo(dias: DiaEstadistica[], hoy: string): ResumenPeriodo {
  const cerrados = dias.filter((d) => d.fecha < hoy)
  const validos = cerrados.filter(registrado)
  const conObjetivo = validos.filter((d) => d.objetivo)
  const objetivoMedio = conObjetivo.length
    ? {
        kcal: mediaDe(conObjetivo, (d) => d.objetivo!.kcal)!,
        proteina: mediaDe(conObjetivo, (d) => d.objetivo!.proteina)!,
        carbohidratos: mediaDe(conObjetivo, (d) => d.objetivo!.carbohidratos)!,
        grasa: mediaDe(conObjetivo, (d) => d.objetivo!.grasa)!,
        fibra: mediaDe(conObjetivo, (d) => d.objetivo!.fibra) ?? 0,
      }
    : undefined
  // Semanas de 7 días contando desde el final del periodo (la última es la más reciente).
  const semanas: ResumenPeriodo['semanas'] = []
  for (let fin = dias.length; fin > 0; fin -= 7) {
    const trozo = dias.slice(Math.max(0, fin - 7), fin)
    const v = trozo.filter((d) => d.fecha < hoy && registrado(d))
    semanas.unshift({ desde: trozo[0].fecha, dias: v.length, kcal: mediaDe(v, (d) => d.kcal), objetivo: mediaDe(v, (d) => d.objetivo?.kcal) })
  }
  return {
    dias: dias.length,
    diasCerrados: cerrados.length,
    diasRegistrados: validos.length,
    diasEnRango: validos.filter(enRangoKcal).length,
    diasEnObjetivo: validos.filter(enObjetivo).length,
    medias: medias(validos),
    objetivoMedio,
    entreno: { sesiones: dias.reduce((s, d) => s + d.sesiones, 0), kcal: dias.reduce((s, d) => s + d.kcalEntreno, 0), dias: dias.filter((d) => d.sesiones > 0).length },
    semanas,
  }
}

// ── Alimentos que más aportan ──────────────────────────────────────────────

export type NutrienteTop = 'kcal' | 'proteina' | 'carbohidratos' | 'grasa' | 'fibra'

export interface EntradaTop {
  nombre: string
  kcal: number
  proteina: number
  carbohidratos: number
  grasa: number
  fibra: number
}

export function topAlimentos(entradas: EntradaTop[], nutriente: NutrienteTop, n = 10): { nombre: string; total: number; veces: number; pct: number }[] {
  const total = entradas.reduce((s, e) => s + e[nutriente], 0)
  const m = new Map<string, { nombre: string; total: number; veces: number }>()
  for (const e of entradas) {
    const k = e.nombre.trim().toLowerCase()
    const v = m.get(k) ?? { nombre: e.nombre.trim(), total: 0, veces: 0 }
    v.total += e[nutriente]
    v.veces++
    m.set(k, v)
  }
  return [...m.values()]
    .filter((v) => v.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, n)
    .map((v) => ({ ...v, pct: total > 0 ? (v.total / total) * 100 : 0 }))
}

// ── Rachas (SEG-08) ────────────────────────────────────────────────────────

export interface Racha {
  actual: number
  mejor: number
}

/**
 * Racha actual y mejor de días consecutivos que cumplen `cumple`. Hoy está en curso: si todavía
 * no cumple, la racha actual cuenta hasta ayer (no se «rompe» por no haber cenado aún).
 */
export function racha(dias: DiaEstadistica[], hoy: string, cumple: (d: DiaEstadistica) => boolean): Racha {
  let mejor = 0
  let seguidos = 0
  for (const d of dias) {
    if (d.fecha > hoy) break
    if (cumple(d)) {
      seguidos++
      mejor = Math.max(mejor, seguidos)
    } else if (d.fecha < hoy) seguidos = 0
  }
  return { actual: seguidos, mejor }
}

export function rachas(dias: DiaEstadistica[], hoy: string): { registro: Racha; objetivo: Racha } {
  return { registro: racha(dias, hoy, registrado), objetivo: racha(dias, hoy, enObjetivo) }
}

/** Media de kcal por mes (para el año): solo días registrados y cerrados. */
export function mediasPorMes(dias: DiaEstadistica[], hoy: string): { mes: string; dias: number; kcal?: number; objetivo?: number }[] {
  const m = new Map<string, DiaEstadistica[]>()
  for (const d of dias) {
    const k = d.fecha.slice(0, 7)
    if (!m.has(k)) m.set(k, [])
    if (d.fecha < hoy && registrado(d)) m.get(k)!.push(d)
  }
  return [...m.entries()].map(([mes, v]) => ({ mes, dias: v.length, kcal: mediaDe(v, (d) => d.kcal), objetivo: mediaDe(v, (d) => d.objetivo?.kcal) }))
}
