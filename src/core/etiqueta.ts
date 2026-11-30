/**
 * Alimento a partir de la tabla de información nutricional de la etiqueta (ALI-05, RN-08).
 * Formato de la etiqueta UE (Reglamento 1169/2011): valores por 100 g o por 100 ml;
 * "hidratos de carbono" no incluyen la fibra (RN-06).
 */
import { kcalCalculadas, kcalIncoherentes, type Nutrientes } from './nutricion'

export interface DatosEtiqueta {
  nombre: string
  marca?: string
  codigoBarras?: string
  base: '100g' | '100ml'
  densidadGml?: number
  kcal?: number
  kj?: number
  grasa?: number
  saturadas?: number
  carbohidratos?: number
  azucares?: number
  fibra?: number
  proteina?: number
  sal?: number
}

export interface ResultadoEtiqueta {
  errores: Record<string, string>
  avisos: string[]
  nutrientes?: Nutrientes
}

export const KJ_POR_KCAL = 4.184

export function validarEtiqueta(d: DatosEtiqueta): ResultadoEtiqueta {
  const errores: Record<string, string> = {}
  const avisos: string[] = []
  if (!d.nombre?.trim()) errores.nombre = 'Escribe un nombre'
  if (d.codigoBarras && !/^\d{6,14}$/.test(d.codigoBarras)) errores.codigoBarras = 'Solo números (de 6 a 14 cifras)'
  const kcal = d.kcal ?? (d.kj !== undefined ? d.kj / KJ_POR_KCAL : undefined)
  if (kcal === undefined) errores.kcal = 'Indica la energía (kcal o kJ)'
  else if (kcal < 0 || kcal > 900) errores.kcal = 'Entre 0 y 900 kcal por 100'
  for (const [campo, v] of [
    ['grasa', d.grasa],
    ['carbohidratos', d.carbohidratos],
    ['proteina', d.proteina],
  ] as const) {
    if (v === undefined) errores[campo] = 'Obligatorio (pon 0 si la etiqueta dice 0)'
    else if (v < 0 || v > 100) errores[campo] = 'Entre 0 y 100 g'
  }
  for (const [campo, v] of [
    ['saturadas', d.saturadas],
    ['azucares', d.azucares],
    ['fibra', d.fibra],
    ['sal', d.sal],
  ] as const) {
    if (v !== undefined && (v < 0 || v > 100)) errores[campo] = 'Entre 0 y 100 g'
  }
  if (d.saturadas !== undefined && d.grasa !== undefined && d.saturadas > d.grasa) errores.saturadas = 'No puede superar a las grasas'
  if (d.azucares !== undefined && d.carbohidratos !== undefined && d.azucares > d.carbohidratos) errores.azucares = 'No puede superar a los hidratos'
  if (d.base === '100ml' && d.densidadGml !== undefined && (d.densidadGml < 0.5 || d.densidadGml > 2)) errores.densidadGml = 'Entre 0,5 y 2 g/ml'
  if (Object.keys(errores).length > 0) return { errores, avisos }

  const nutrientes: Nutrientes = {
    kcal: kcal!,
    proteina: d.proteina!,
    grasa: d.grasa!,
    carbohidratosDisponibles: d.carbohidratos!,
  }
  if (d.saturadas !== undefined) nutrientes.saturadas = d.saturadas
  if (d.azucares !== undefined) nutrientes.azucares = d.azucares
  if (d.fibra !== undefined) nutrientes.fibra = d.fibra
  if (d.sal !== undefined) nutrientes.sal = d.sal

  if (kcalIncoherentes(nutrientes)) {
    avisos.push(
      `Las kcal (${Math.round(kcal!)}) no cuadran con los macros (≈ ${Math.round(kcalCalculadas(nutrientes))} kcal). Revisa la etiqueta; puedes guardar igualmente.`,
    )
  }
  return { errores, avisos, nutrientes }
}
