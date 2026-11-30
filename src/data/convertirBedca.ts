/**
 * Convierte los datos descargados de BEDCA (scripts/importar-bedca.mjs) en Alimentos de la app.
 * - Energía: BEDCA da kJ → kcal = kJ / 4,184.
 * - Carbohidratos: BEDCA da carbohidratos disponibles (sin fibra), comprobado con su energía
 *   (17 kJ/g para los carbohidratos y 8 kJ/g para la fibra) → igual que la etiqueta UE (RN-06).
 * - Sal = sodio × 2,5 (RN-32).
 */
import type { Nutrientes } from '../core/nutricion'
import { salDesdeSodio } from '../core/nutricion'

export interface BedcaCrudo {
  idFuente: string
  nombre: string
  nombreNormalizado: string
  grupo: string
  porcionComestible: number
  n: {
    energiaKj: number
    proteina?: number
    grasa?: number
    saturadas?: number
    carbohidratos?: number
    fibra?: number
    alcohol?: number
    sodio?: number // mg
  }
  micros: Record<string, number>
}

export interface AlimentoBedca {
  id: string
  nombre: string
  nombreNormalizado: string
  fuente: 'bedca'
  idFuente: string
  grupo: string
  base: '100g'
  porcionComestible: number
  nutrientes: Nutrientes
  completitud: number
}

export const KJ_POR_KCAL = 4.184

export function bedcaAAlimento(b: BedcaCrudo): AlimentoBedca {
  const n = b.n
  const nutrientes: Nutrientes = {
    kcal: n.energiaKj / KJ_POR_KCAL,
    proteina: n.proteina ?? 0,
    grasa: n.grasa ?? 0,
    carbohidratosDisponibles: n.carbohidratos ?? 0,
  }
  if (n.saturadas !== undefined) nutrientes.saturadas = n.saturadas
  if (n.fibra !== undefined) nutrientes.fibra = n.fibra
  if (n.alcohol !== undefined) nutrientes.alcohol = n.alcohol
  if (n.sodio !== undefined) {
    nutrientes.sodio = n.sodio / 1000 // g
    nutrientes.sal = salDesdeSodio(n.sodio / 1000)
  }
  if (Object.keys(b.micros).length > 0) nutrientes.micros = { ...b.micros }

  const completitud =
    Object.keys(n).filter((k) => k !== 'energiaKj').length + 1 + Object.keys(b.micros).length

  return {
    id: `bedca-${b.idFuente}`,
    nombre: b.nombre,
    nombreNormalizado: b.nombreNormalizado,
    fuente: 'bedca',
    idFuente: b.idFuente,
    grupo: b.grupo,
    base: '100g',
    porcionComestible: b.porcionComestible,
    nutrientes,
    completitud,
  }
}
