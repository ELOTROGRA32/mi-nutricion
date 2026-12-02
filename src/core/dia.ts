/**
 * Resumen de un día del diario (ALI-01, NUT-05, NUT-06): totales, restantes, estado y comidas con
 * su objetivo ajustado por la reasignación.
 */
import { estadoKcal, restante, type ComidaReparto, type EstadoObjetivo, type ObjetivoMacros } from './objetivos'
import type { Nutrientes } from './nutricion'
import { carbohidratosTotales } from './nutricion'
import { comidasTerminadas, objetivosAjustados, type ConfigReasignacion } from './reasignacion'

/** Lo mínimo de una entrada que necesita el resumen. */
export interface EntradaResumen {
  tipo?: 'alimento' | 'manual' | 'ia'
  alimentoId?: string
  id: string
  comidaId: string
  nombre: string
  gramos: number
  unidad: 'g' | 'ml'
  cantidad: number
  nutrientes: Nutrientes
  estado: 'comida' | 'planificada'
  orden: number
}

export interface ComidaDelDia {
  id: string
  nombre: string
  entradas: EntradaResumen[]
  consumido: ObjetivoMacros
  /** Lo planificado y aún no marcado como comido (no suma). */
  planificado: ObjetivoMacros
  numPlanificadas: number
  objetivo: ObjetivoMacros // ajustado (o el original si la reasignación está desactivada)
  objetivoOriginal: ObjetivoMacros
  terminada: boolean
  ajustada: boolean
}

export interface ResumenDia {
  consumido: ObjetivoMacros & { fibra: number }
  objetivo: ObjetivoMacros
  restante: ObjetivoMacros
  estado: EstadoObjetivo
  /** Total planificado pendiente de marcar. */
  planificado: ObjetivoMacros
  comidas: ComidaDelDia[]
}

export const cero = (): ObjetivoMacros => ({ kcal: 0, proteina: 0, grasa: 0, carbohidratos: 0 })

/** Macros de una entrada (carbohidratos totales: decisión del usuario, D13). */
export function macrosEntrada(n: Nutrientes): ObjetivoMacros {
  return { kcal: n.kcal, proteina: n.proteina, grasa: n.grasa, carbohidratos: carbohidratosTotales(n) }
}

function sumar(a: ObjetivoMacros, b: ObjetivoMacros): ObjetivoMacros {
  return { kcal: a.kcal + b.kcal, proteina: a.proteina + b.proteina, grasa: a.grasa + b.grasa, carbohidratos: a.carbohidratos + b.carbohidratos }
}

export function resumirDia(params: {
  entradas: EntradaResumen[]
  objetivo: ObjetivoMacros
  reparto: ComidaReparto[]
  reasignacion: ConfigReasignacion
  dia: 'pasado' | 'hoy' | 'futuro'
  minutosAhora: number
}): ResumenDia {
  const { objetivo, reparto, reasignacion, dia, minutosAhora } = params
  const comidas = params.entradas.filter((e) => e.estado === 'comida')
  const porComida: Record<string, ObjetivoMacros> = {}
  let fibra = 0
  for (const e of comidas) {
    porComida[e.comidaId] = sumar(porComida[e.comidaId] ?? cero(), macrosEntrada(e.nutrientes))
    fibra += e.nutrientes.fibra ?? 0
  }
  const plan: Record<string, { m: ObjetivoMacros; n: number }> = {}
  for (const e of params.entradas) {
    if (e.estado !== 'planificada') continue
    const x = (plan[e.comidaId] ??= { m: cero(), n: 0 })
    x.m = sumar(x.m, macrosEntrada(e.nutrientes))
    x.n++
  }
  const terminadas = comidasTerminadas({
    reparto,
    conRegistros: new Set(comidas.map((e) => e.comidaId)),
    dia,
    minutosAhora,
  })
  const ajustados = objetivosAjustados({ objetivoDia: objetivo, reparto, consumido: porComida, terminadas, config: reasignacion })
  const consumidoTotal = Object.values(porComida).reduce(sumar, cero())

  return {
    consumido: { ...consumidoTotal, fibra },
    objetivo,
    restante: restante(objetivo, consumidoTotal),
    estado: estadoKcal(consumidoTotal.kcal, objetivo.kcal),
    planificado: Object.values(plan).map((x) => x.m).reduce(sumar, cero()),
    comidas: ajustados.map((a) => ({
      id: a.id,
      nombre: a.nombre,
      entradas: params.entradas.filter((e) => e.comidaId === a.id).sort((x, y) => x.orden - y.orden),
      consumido: porComida[a.id] ?? cero(),
      planificado: plan[a.id]?.m ?? cero(),
      numPlanificadas: plan[a.id]?.n ?? 0,
      objetivo: a.ajustado,
      objetivoOriginal: a.original,
      terminada: a.terminada,
      ajustada: !a.terminada && Math.abs(a.ajustado.kcal - a.original.kcal) >= 1,
    })),
  }
}

/** Estado de un día para el punto de la tira semanal y el calendario. */
export type EstadoPunto = 'vacio' | 'registrado' | 'en_objetivo'

export function estadoPunto(kcalConsumidas: number, kcalObjetivo: number | undefined, hayEntradas: boolean): EstadoPunto {
  if (!hayEntradas) return 'vacio'
  if (kcalObjetivo && estadoKcal(kcalConsumidas, kcalObjetivo) === 'en_rango') return 'en_objetivo'
  return 'registrado'
}
