/**
 * Cocinado en lote (REC-03, RN-52): una tanda de una receta con su propio peso cocinado.
 * Los nutrientes por 100 g del lote salen de los ingredientes y del peso de ESA tanda.
 * Lo que queda = peso total − gramos registrados (se calcula, no se guarda).
 */
import { escalar, type Nutrientes } from './nutricion'
import { totales, type DatosReceta } from './recetas'
import { deISO } from './fechas'

export const DIAS_LOTE = 7

export function por100gLote(receta: Pick<DatosReceta, 'ingredientes'>, pesoTotalG: number): Nutrientes {
  if (!(pesoTotalG > 0)) throw new RangeError('Peso del lote no válido')
  return escalar(totales(receta), (100 * 100) / pesoTotalG)
}

export function diasDesde(fecha: string, hoy: string): number {
  return Math.round((deISO(hoy).getTime() - deISO(fecha).getTime()) / 86_400_000)
}

export type EstadoLote = 'activo' | 'agotado' | 'caducado' | 'terminado'

/** RN-52: se archiva al llegar a 0 g, al cabo de 7 días o al terminarlo a mano. */
export function estadoLote(l: { fecha: string; pesoTotalG: number; terminadoEn?: string }, gramosRegistrados: number, hoy: string): EstadoLote {
  if (l.terminadoEn) return 'terminado'
  if (l.pesoTotalG - gramosRegistrados <= 0.5) return 'agotado'
  if (diasDesde(l.fecha, hoy) >= DIAS_LOTE) return 'caducado'
  return 'activo'
}
