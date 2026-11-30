/**
 * Reasignación automática entre comidas (NUT-06, RN-19, D15 — petición del usuario 2026-11-30).
 *
 * Cuando una comida se da por terminada, la diferencia entre su objetivo y lo consumido
 * (lo que sobra o lo que se ha excedido) pasa a las comidas que quedan abiertas:
 *  - "proporcional": en proporción al porcentaje original de cada comida abierta (por defecto);
 *  - "siguiente": todo a la siguiente comida abierta.
 * Se hace nutriente a nutriente; ningún objetivo de comida baja de 0; el total del día no cambia
 * (salvo el exceso que no cabe porque las comidas restantes ya están en 0).
 */
import type { ComidaReparto, ObjetivoMacros } from './objetivos'

export type ModoReasignacion = 'proporcional' | 'siguiente'

export interface ConfigReasignacion {
  activa: boolean
  modo: ModoReasignacion
}

export const REASIGNACION_DEFECTO: ConfigReasignacion = { activa: true, modo: 'proporcional' }

/** Franjas horarias por defecto (RN-42), en minutos desde las 00:00. La cena termina a las 6:00 del día siguiente. */
export const FRANJAS_DEFECTO: Record<string, { inicio: number; fin: number }> = {
  desayuno: { inicio: 6 * 60, fin: 11 * 60 },
  comida: { inicio: 11 * 60, fin: 16 * 60 + 30 },
  merienda: { inicio: 16 * 60 + 30, fin: 19 * 60 + 30 },
  cena: { inicio: 19 * 60 + 30, fin: 30 * 60 },
}

const CLAVES = ['kcal', 'proteina', 'grasa', 'carbohidratos'] as const
const cero = (): ObjetivoMacros => ({ kcal: 0, proteina: 0, grasa: 0, carbohidratos: 0 })

/**
 * Comidas terminadas: las anteriores a la última comida con registros, y las que ya pasaron
 * su franja horaria. En días pasados están todas terminadas; en días futuros, ninguna.
 */
export function comidasTerminadas(params: {
  reparto: ComidaReparto[]
  conRegistros: Set<string>
  dia: 'pasado' | 'hoy' | 'futuro'
  minutosAhora: number
  franjas?: Record<string, { inicio: number; fin: number }>
}): Set<string> {
  const { reparto, conRegistros, dia, minutosAhora } = params
  const franjas = params.franjas ?? FRANJAS_DEFECTO
  if (dia === 'pasado') return new Set(reparto.map((c) => c.id))
  if (dia === 'futuro') return new Set()
  let ultimaConRegistros = -1
  reparto.forEach((c, i) => {
    if (conRegistros.has(c.id)) ultimaConRegistros = i
  })
  const terminadas = new Set<string>()
  reparto.forEach((c, i) => {
    const f = franjas[c.id]
    const pasoLaFranja = f !== undefined && minutosAhora >= f.fin
    if (i < ultimaConRegistros || pasoLaFranja) terminadas.add(c.id)
  })
  return terminadas
}

export interface ObjetivoComidaAjustado {
  id: string
  nombre: string
  original: ObjetivoMacros
  ajustado: ObjetivoMacros
  terminada: boolean
}

/**
 * Calcula el objetivo ajustado de cada comida. Las comidas terminadas conservan su objetivo original
 * (para mostrar cómo fue); su diferencia se reparte entre las abiertas.
 */
export function objetivosAjustados(params: {
  objetivoDia: ObjetivoMacros
  reparto: ComidaReparto[]
  consumido: Record<string, ObjetivoMacros>
  terminadas: Set<string>
  config: ConfigReasignacion
}): ObjetivoComidaAjustado[] {
  const { objetivoDia, reparto, consumido, terminadas, config } = params
  const original = (c: ComidaReparto): ObjetivoMacros => {
    const f = c.porcentaje / 100
    return {
      kcal: objetivoDia.kcal * f,
      proteina: objetivoDia.proteina * f,
      grasa: objetivoDia.grasa * f,
      carbohidratos: objetivoDia.carbohidratos * f,
    }
  }
  const res: ObjetivoComidaAjustado[] = reparto.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    original: original(c),
    ajustado: original(c),
    terminada: terminadas.has(c.id),
  }))
  if (!config.activa) return res

  // Diferencia acumulada de las comidas terminadas (positivo = sobra, negativo = exceso).
  const diferencia = cero()
  for (const r of res) {
    if (!r.terminada) continue
    const comido = consumido[r.id] ?? cero()
    for (const k of CLAVES) diferencia[k] += r.original[k] - comido[k]
  }
  const abiertas = res.filter((r) => !r.terminada)
  if (abiertas.length === 0) return res

  for (const k of CLAVES) {
    let pendiente = diferencia[k]
    if (pendiente === 0) continue
    if (config.modo === 'siguiente') {
      // Todo a la siguiente abierta; si un exceso la deja en 0, el resto pasa a la siguiente.
      for (const r of abiertas) {
        const nuevo = r.ajustado[k] + pendiente
        if (nuevo >= 0) {
          r.ajustado[k] = nuevo
          pendiente = 0
          break
        }
        pendiente = nuevo
        r.ajustado[k] = 0
      }
    } else {
      // Proporcional al peso original; si un exceso deja alguna en 0, se reparte lo que falta entre las demás.
      let candidatas = abiertas.filter((r) => r.ajustado[k] > 0 || pendiente > 0)
      for (let vuelta = 0; vuelta < abiertas.length && Math.abs(pendiente) > 1e-9 && candidatas.length > 0; vuelta++) {
        const pesoTotal = candidatas.reduce((s, r) => s + r.original[k], 0) || candidatas.length
        let sobrante = 0
        const siguientes: ObjetivoComidaAjustado[] = []
        for (const r of candidatas) {
          const peso = pesoTotal === candidatas.length && candidatas.every((x) => x.original[k] === 0) ? 1 : r.original[k]
          const nuevo = r.ajustado[k] + (pendiente * peso) / pesoTotal
          if (nuevo < 0) {
            sobrante += nuevo
            r.ajustado[k] = 0
          } else {
            r.ajustado[k] = nuevo
            if (nuevo > 0) siguientes.push(r)
          }
        }
        pendiente = sobrante
        candidatas = siguientes
      }
    }
  }
  return res
}

/** Comida por defecto según la hora (RN-42). */
export function comidaPorHora(minutos: number, franjas: Record<string, { inicio: number; fin: number }> = FRANJAS_DEFECTO): string {
  for (const [id, f] of Object.entries(franjas)) {
    if (minutos >= f.inicio && minutos < f.fin) return id
    if (f.fin > 24 * 60 && minutos < f.fin - 24 * 60) return id // la cena sigue de madrugada
  }
  return 'desayuno'
}
