/**
 * Recetas (REC-01, REC-02): nutrientes totales, por 100 g y por ración (RN-50), reescalado de raciones
 * y gramos sugeridos para lo que te queda de la comida (RN-51).
 */
import { macrosEntrada } from './dia'
import { escalar, sumar, type Nutrientes } from './nutricion'
import type { ObjetivoMacros } from './objetivos'

export interface Ingrediente {
  alimentoId?: string
  nombre: string
  cantidad: number
  unidad: 'g' | 'ml'
  gramos: number
  /** Copia de los nutrientes de esa cantidad. */
  nutrientes: Nutrientes
}

export interface DatosReceta {
  ingredientes: Ingrediente[]
  pesoFinalG?: number
  raciones?: number
}

export function pesoCrudo(r: Pick<DatosReceta, 'ingredientes'>): number {
  return r.ingredientes.reduce((s, i) => s + i.gramos, 0)
}

/** Peso que corresponde a los nutrientes totales: el final cocinado o, si no hay, la suma en crudo. */
export function pesoBase(r: DatosReceta): number {
  return r.pesoFinalG && r.pesoFinalG > 0 ? r.pesoFinalG : pesoCrudo(r)
}

export function totales(r: Pick<DatosReceta, 'ingredientes'>): Nutrientes {
  return sumar(r.ingredientes.map((i) => i.nutrientes))
}

/** RN-50: por 100 g = totales × 100 / peso base. */
export function por100g(r: DatosReceta): Nutrientes {
  const p = pesoBase(r)
  if (p <= 0) return { kcal: 0, proteina: 0, grasa: 0, carbohidratosDisponibles: 0 }
  return escalar(totales(r), (100 * 100) / p)
}

export function pesoRacion(r: DatosReceta): number | undefined {
  return r.raciones && r.raciones > 0 ? pesoBase(r) / r.raciones : undefined
}

/** «Modificar raciones»: reescala todos los ingredientes (y el peso final) proporcionalmente. */
export function reescalar<T extends DatosReceta>(r: T, nuevasRaciones: number): T {
  if (!r.raciones || r.raciones <= 0 || nuevasRaciones <= 0) throw new RangeError('Raciones no válidas')
  const f = nuevasRaciones / r.raciones
  return {
    ...r,
    raciones: nuevasRaciones,
    pesoFinalG: r.pesoFinalG ? r.pesoFinalG * f : undefined,
    ingredientes: r.ingredientes.map((i) => ({ ...i, cantidad: i.cantidad * f, gramos: i.gramos * f, nutrientes: escalar(i.nutrientes, f * 100) })),
  }
}

export interface Sugerencia {
  gramos: number
  /** kcal de esa cantidad respecto a las que quedan (1 = justo). */
  ajusteKcal: number
}

/**
 * RN-51: gramos que mejor encajan en lo que queda de la comida (kcal y macros, desviaciones relativas
 * ponderadas; las kcal pesan el doble), limitados a 0,5–2 raciones si hay raciones (si no, 50–1000 g)
 * y redondeados a 5 g. Sin restante de kcal → no hay sugerencia.
 */
export function gramosSugeridos(por100: Nutrientes, restante: ObjetivoMacros, racionG?: number): Sugerencia | undefined {
  if (restante.kcal <= 0) return undefined
  const a = macrosEntrada(por100)
  const pares: [number, number, number][] = [
    [a.kcal / 100, restante.kcal, 2],
    [a.proteina / 100, restante.proteina, 1],
    [a.carbohidratos / 100, restante.carbohidratos, 1],
    [a.grasa / 100, restante.grasa, 1],
  ]
  let num = 0
  let den = 0
  for (const [porG, r, w] of pares) {
    if (r <= 0) continue
    num += (w * porG * r) / (r * r)
    den += (w * porG * porG) / (r * r)
  }
  if (den === 0) return undefined
  const [min, max] = racionG ? [racionG * 0.5, racionG * 2] : [50, 1000]
  const g = Math.round(Math.min(max, Math.max(min, num / den)) / 5) * 5
  return { gramos: g, ajusteKcal: ((a.kcal / 100) * g) / restante.kcal }
}

/** Desglosar: ingredientes escalados a los gramos comidos de la receta (conserva los totales exactos). */
export function desglosar(r: DatosReceta, gramosComidos: number): Ingrediente[] {
  const f = gramosComidos / pesoBase(r)
  return r.ingredientes.map((i) => ({ ...i, cantidad: i.cantidad * f, gramos: i.gramos * f, nutrientes: escalar(i.nutrientes, f * 100) }))
}
