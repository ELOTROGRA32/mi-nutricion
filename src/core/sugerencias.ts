/**
 * Sugerencias según la comida y el día de la semana (ALI-08, RN-44) y detección de comidas que se
 * repiten para proponer guardarlas como habituales (REC-04, RN-45). Funciones puras.
 */
import { deISO, sumarDias } from './fechas'

/** Lo mínimo de una entrada del diario para estas cuentas. */
export interface UsoDiario {
  alimentoId: string
  comidaId: string
  fecha: string
}

export const VENTANA_SUGERENCIAS = 90
export const VIDA_MEDIA_DIAS = 21
export const PESO_MISMO_DIA_SEMANA = 3
export const MIN_USOS_SUGERENCIA = 2

/**
 * Alimentos más probables para una comida en una fecha: cada uso de esa comida en los últimos 90 días
 * puntúa 0,5^(días/21) (lo reciente pesa más) y ×3 si fue el mismo día de la semana.
 * Solo entran los alimentos con al menos 2 usos en esa comida.
 */
export function puntuarSugerencias(usos: UsoDiario[], comidaId: string, fecha: string, n = 6): { alimentoId: string; puntos: number; usos: number }[] {
  const desde = sumarDias(fecha, -VENTANA_SUGERENCIAS)
  const dia = deISO(fecha).getDay()
  const m = new Map<string, { puntos: number; usos: number }>()
  for (const u of usos) {
    if (u.comidaId !== comidaId || u.fecha >= fecha || u.fecha < desde) continue
    const dias = (deISO(fecha).getTime() - deISO(u.fecha).getTime()) / 86_400_000
    const p = Math.pow(0.5, dias / VIDA_MEDIA_DIAS) * (deISO(u.fecha).getDay() === dia ? PESO_MISMO_DIA_SEMANA : 1)
    const v = m.get(u.alimentoId) ?? { puntos: 0, usos: 0 }
    v.puntos += p
    v.usos++
    m.set(u.alimentoId, v)
  }
  return [...m.entries()]
    .filter(([, v]) => v.usos >= MIN_USOS_SUGERENCIA)
    .map(([alimentoId, v]) => ({ alimentoId, ...v }))
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, n)
}

// ── Comidas que se repiten (RN-45) ─────────────────────────────────────────

export const VENTANA_REPETIDAS = 30
export const MIN_VECES_REPETIDA = 3

export interface ComidaRepetida {
  /** comidaId|ids ordenados: identifica el grupo (para no volver a proponerlo). */
  clave: string
  comidaId: string
  alimentoIds: string[]
  veces: number
  ultimaFecha: string
}

export const claveGrupo = (comidaId: string, ids: string[]) => `${comidaId}|${[...new Set(ids)].sort().join(',')}`

/**
 * Grupos de ≥ 2 alimentos registrados juntos (exactamente los mismos) en la misma comida en ≥ 3 días
 * de los últimos 30 (hasta `hoy`, incluido). De más a menos veces.
 */
export function detectarRepetidas(usos: UsoDiario[], hoy: string): ComidaRepetida[] {
  const desde = sumarDias(hoy, -(VENTANA_REPETIDAS - 1))
  const porComida = new Map<string, { fecha: string; comidaId: string; ids: Set<string> }>()
  for (const u of usos) {
    if (u.fecha < desde || u.fecha > hoy) continue
    const k = `${u.fecha}|${u.comidaId}`
    const v = porComida.get(k) ?? { fecha: u.fecha, comidaId: u.comidaId, ids: new Set<string>() }
    v.ids.add(u.alimentoId)
    porComida.set(k, v)
  }
  const grupos = new Map<string, ComidaRepetida>()
  for (const c of porComida.values()) {
    if (c.ids.size < 2) continue
    const clave = claveGrupo(c.comidaId, [...c.ids])
    const g = grupos.get(clave) ?? { clave, comidaId: c.comidaId, alimentoIds: [...c.ids].sort(), veces: 0, ultimaFecha: c.fecha }
    g.veces++
    if (c.fecha > g.ultimaFecha) g.ultimaFecha = c.fecha
    grupos.set(clave, g)
  }
  return [...grupos.values()].filter((g) => g.veces >= MIN_VECES_REPETIDA).sort((a, b) => b.veces - a.veces || b.ultimaFecha.localeCompare(a.ultimaFecha))
}
