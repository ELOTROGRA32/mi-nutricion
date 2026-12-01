/**
 * Motor de cálculo nutricional.
 * Reglas: RN-01…RN-08 (02_ESPECIFICACION/05_reglas_negocio.md)
 */

/** Nutrientes expresados por 100 g (o 100 ml) o ya escalados a una cantidad. */
export interface Nutrientes {
  kcal: number;
  proteina: number;
  grasa: number;
  saturadas?: number;
  /** Carbohidratos disponibles (sin fibra), como en la etiqueta UE. RN-05 */
  carbohidratosDisponibles: number;
  azucares?: number;
  fibra?: number;
  sal?: number;
  sodio?: number;
  polioles?: number;
  alcohol?: number;
  /** Micronutrientes por clave (calcio, hierro, vitaminaC…). */
  micros?: Record<string, number>;
}

/** Origen de los datos de un alimento (RN-06, RN-40). */
export type FuenteDatos = 'bedca' | 'off' | 'usda' | 'propio' | 'ia_estimado' | 'receta';

const CAMPOS_ESCALABLES = [
  'kcal',
  'proteina',
  'grasa',
  'saturadas',
  'carbohidratosDisponibles',
  'azucares',
  'fibra',
  'sal',
  'sodio',
  'polioles',
  'alcohol',
] as const;

/** RN-01: valor = valor_por_100 × gramos / 100. Los campos ausentes siguen ausentes. */
export function escalar(por100: Nutrientes, gramos: number): Nutrientes {
  if (!Number.isFinite(gramos) || gramos < 0) {
    throw new RangeError(`Cantidad no válida: ${gramos}`);
  }
  const f = gramos / 100;
  const out: Nutrientes = { kcal: 0, proteina: 0, grasa: 0, carbohidratosDisponibles: 0 };
  for (const campo of CAMPOS_ESCALABLES) {
    const v = por100[campo];
    if (v !== undefined) out[campo] = v * f;
  }
  if (por100.micros) {
    out.micros = {};
    for (const [k, v] of Object.entries(por100.micros)) out.micros[k] = v * f;
  }
  return out;
}

/** RN-02: convierte ml a gramos con la densidad (1 g/ml por defecto). */
export function mlAGramos(ml: number, densidadGml = 1): number {
  if (densidadGml <= 0) throw new RangeError('La densidad debe ser positiva');
  return ml * densidadGml;
}

/** Suma de nutrientes sin redondear (RN-04). Un campo opcional solo aparece si alguno lo tiene. */
export function sumar(lista: Nutrientes[]): Nutrientes {
  const total: Nutrientes = { kcal: 0, proteina: 0, grasa: 0, carbohidratosDisponibles: 0 };
  for (const n of lista) {
    for (const campo of CAMPOS_ESCALABLES) {
      const v = n[campo];
      if (v !== undefined) total[campo] = (total[campo] ?? 0) + v;
    }
    if (n.micros) {
      total.micros ??= {};
      for (const [k, v] of Object.entries(n.micros)) total.micros[k] = (total.micros[k] ?? 0) + v;
    }
  }
  return total;
}

/** RN-05: carbohidratos totales = disponibles + fibra. */
export function carbohidratosTotales(n: Nutrientes): number {
  return n.carbohidratosDisponibles + (n.fibra ?? 0);
}

/** RN-05: carbohidratos netos = disponibles. */
export function carbohidratosNetos(n: Nutrientes): number {
  return n.carbohidratosDisponibles;
}

/**
 * RN-06: normaliza el valor de carbohidratos de la fuente a "disponibles".
 * - Etiqueta UE (bedca*, off, propio): el carbohidrato ya excluye la fibra.
 * - USDA ("by difference"): incluye la fibra → se resta.
 * *BEDCA: pendiente de verificar en la importación; por ahora se trata como UE.
 */
export function normalizarCarbohidratos(
  valorFuente: number,
  fibra: number | undefined,
  fuente: FuenteDatos,
): number {
  if (fuente === 'usda') return Math.max(0, valorFuente - (fibra ?? 0));
  return valorFuente;
}

/** RN-07: factores de energía (kcal/g). Alcohol y polioles: pendientes de verificar en el anexo XIV. */
export const FACTORES_KCAL = {
  proteina: 4,
  carbohidratosDisponibles: 4,
  grasa: 9,
  fibra: 2,
  alcohol: 7,
  polioles: 2.4,
} as const;

/** RN-07: energía calculada a partir de los macronutrientes. */
export function kcalCalculadas(n: Omit<Nutrientes, 'kcal'> & { kcal?: number }): number {
  return (
    n.proteina * FACTORES_KCAL.proteina +
    n.carbohidratosDisponibles * FACTORES_KCAL.carbohidratosDisponibles +
    n.grasa * FACTORES_KCAL.grasa +
    (n.fibra ?? 0) * FACTORES_KCAL.fibra +
    (n.alcohol ?? 0) * FACTORES_KCAL.alcohol +
    (n.polioles ?? 0) * FACTORES_KCAL.polioles
  );
}

/** RN-08: aviso si las kcal declaradas difieren más de un 15 % de las calculadas. */
export function kcalIncoherentes(n: Nutrientes, tolerancia = 0.15): boolean {
  const calc = kcalCalculadas(n);
  if (calc === 0) return n.kcal > 0;
  return Math.abs(n.kcal - calc) / calc > tolerancia;
}

/** RN-32: sal = sodio × 2,5. */
export function salDesdeSodio(sodioG: number): number {
  return sodioG * 2.5;
}

/** RN-04: redondeo para mostrar gramos: 1 decimal por debajo de 10 g; entero a partir de 10. */
export function redondearGramos(g: number): number {
  return Math.abs(g) < 10 ? Math.round(g * 10) / 10 : Math.round(g);
}

/** RN-04: kcal se muestran enteras. */
export function redondearKcal(kcal: number): number {
  return Math.round(kcal);
}

/** Formato español (coma decimal) para mostrar en pantalla. */
export function formatoNumero(v: number, decimales = 0): string {
  return v.toLocaleString('es-ES', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
}

/**
 * Cantidad en la base de los datos del alimento (g si son por 100 g, ml si son por 100 ml) y en gramos (RN-01, RN-02).
 */
export function convertirCantidad(
  base: '100g' | '100ml',
  densidadGml: number | undefined,
  cantidad: number,
  unidad: 'g' | 'ml',
): { gramos: number; enBase: number } {
  const d = densidadGml ?? 1
  const gramos = unidad === 'ml' ? mlAGramos(cantidad, d) : cantidad
  const enBase = base === '100ml' ? (unidad === 'ml' ? cantidad : cantidad / d) : gramos
  return { gramos, enBase }
}
