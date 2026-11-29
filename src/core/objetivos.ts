/**
 * Cálculo de objetivos nutricionales.
 * Reglas: RN-10…RN-18 (02_ESPECIFICACION/05_reglas_negocio.md) · decisión D1.
 */

export type Sexo = 'H' | 'M';
export type TipoObjetivo = 'perder' | 'mantener' | 'ganar';
export type ModoEntreno = 'fijo' | 'entreno';
export type PresetMacros = 'equilibrado' | 'alto_proteina' | 'bajo_carbohidratos';

/** RN-11: PAL por nivel. Modo fijo incluye el entreno habitual; modo entreno solo estilo de vida. */
export const PAL = {
  fijo: { sedentario: 1.4, ligero: 1.55, activo: 1.8, muy_activo: 2.1 },
  entreno: { sentado: 1.4, de_pie_a_ratos: 1.5, de_pie: 1.6, fisico: 1.75 },
} as const;

export const KCAL_POR_KG = 7700;

/** RN-10: Mifflin-St Jeor. */
export function bmrMifflin(sexo: Sexo, pesoKg: number, alturaCm: number, edad: number): number {
  const base = 10 * pesoKg + 6.25 * alturaCm - 5 * edad;
  return sexo === 'H' ? base + 5 : base - 161;
}

/** RN-10: Katch-McArdle (requiere % de grasa fiable). */
export function bmrKatchMcArdle(pesoKg: number, grasaPct: number): number {
  const masaMagra = pesoKg * (1 - grasaPct / 100);
  return 370 + 21.6 * masaMagra;
}

/** Edad cumplida en una fecha. */
export function edadEn(fechaNacimiento: Date, hoy: Date): number {
  let edad = hoy.getFullYear() - fechaNacimiento.getFullYear();
  const m = hoy.getMonth() - fechaNacimiento.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < fechaNacimiento.getDate())) edad--;
  return edad;
}

/** RN-11 */
export function tdee(bmr: number, pal: number): number {
  return bmr * pal;
}

/** RN-12: ajuste diario en kcal (negativo = déficit) para un ritmo en % de peso/semana. */
export function ajusteDiario(tipo: TipoObjetivo, ritmoPctSemana: number, pesoKg: number): number {
  if (tipo === 'mantener') return 0;
  const kgSemana = (ritmoPctSemana / 100) * pesoKg;
  const kcal = (kgSemana * KCAL_POR_KG) / 7;
  return tipo === 'perder' ? -kcal : kcal;
}

export interface Seguridad {
  edad: number;
  embarazo?: boolean;
  lactancia?: boolean;
  tca?: boolean;
}

export interface ResultadoObjetivo {
  bmr: number;
  tdee: number;
  ajuste: number;
  kcal: number;
  /** Ritmo realmente aplicado tras los límites de seguridad. */
  ritmoAplicado: number;
  avisos: string[];
}

export const RITMO_MAX_PERDIDA = 1;

/** RN-12 + RN-13: objetivo calórico con límites de seguridad. */
export function calcularObjetivoKcal(params: {
  bmr: number;
  pal: number;
  tipo: TipoObjetivo;
  ritmoPctSemana: number;
  pesoKg: number;
  seguridad: Seguridad;
}): ResultadoObjetivo {
  const { bmr, pal, pesoKg, seguridad } = params;
  let { tipo, ritmoPctSemana } = params;
  const avisos: string[] = [];
  const gasto = tdee(bmr, pal);

  const sinDeficit =
    seguridad.edad < 18 || seguridad.embarazo || seguridad.lactancia || seguridad.tca;
  if (sinDeficit && tipo === 'perder') {
    tipo = 'mantener';
    ritmoPctSemana = 0;
    avisos.push(
      'Por seguridad no se calcula un déficit. Consulta a un profesional sanitario.',
    );
  }
  if (tipo === 'perder' && ritmoPctSemana > RITMO_MAX_PERDIDA) {
    ritmoPctSemana = RITMO_MAX_PERDIDA;
    avisos.push('El ritmo de pérdida se ha limitado al 1 % del peso por semana.');
  }

  let ajuste = ajusteDiario(tipo, ritmoPctSemana, pesoKg);
  let kcal = gasto + ajuste;

  if (tipo === 'perder' && kcal < bmr) {
    // Limitar el ritmo para no bajar del BMR.
    const deficitMax = gasto - bmr;
    ritmoPctSemana = ((deficitMax * 7) / KCAL_POR_KG / pesoKg) * 100;
    ajuste = -deficitMax;
    kcal = bmr;
    avisos.push(
      'El objetivo no puede bajar de tu metabolismo basal; se ha reducido el ritmo de pérdida.',
    );
  }

  return { bmr, tdee: gasto, ajuste, kcal, ritmoAplicado: ritmoPctSemana, avisos };
}

export interface ObjetivoMacros {
  kcal: number;
  proteina: number;
  grasa: number;
  carbohidratos: number;
}

/** RN-15: peso de referencia para la proteína (IMC ≥ 30 → peso a IMC 25). */
export function pesoReferenciaProteina(pesoKg: number, alturaCm: number): number {
  const m = alturaCm / 100;
  const imc = pesoKg / (m * m);
  return imc >= 30 ? 25 * m * m : pesoKg;
}

/** RN-15: reparto de macros. Los carbohidratos son el resto (nunca negativos). */
export function calcularMacros(params: {
  kcal: number;
  pesoKg: number;
  alturaCm: number;
  preset: PresetMacros;
  proteinaGkg?: number;
  grasaPct?: number;
}): ObjetivoMacros {
  const { kcal, preset } = params;
  const defectos: Record<PresetMacros, { p: number; g: number }> = {
    equilibrado: { p: 1.6, g: 30 },
    alto_proteina: { p: 2.2, g: 30 },
    bajo_carbohidratos: { p: 2.0, g: 35 },
  };
  const pGkg = params.proteinaGkg ?? defectos[preset].p;
  const gPct = params.grasaPct ?? defectos[preset].g;
  if (gPct < 20 || gPct > 35) throw new RangeError('La grasa debe estar entre el 20 % y el 35 %');

  const proteina = pGkg * pesoReferenciaProteina(params.pesoKg, params.alturaCm);
  const grasa = (kcal * gPct) / 100 / 9;
  const carbohidratos = Math.max(0, (kcal - proteina * 4 - grasa * 9) / 4);
  return { kcal, proteina, grasa, carbohidratos };
}

export interface ComidaReparto {
  id: string;
  nombre: string;
  porcentaje: number;
}

/** RN-16: reparto por defecto (D7). */
export const REPARTO_DEFECTO: ComidaReparto[] = [
  { id: 'desayuno', nombre: 'Desayuno', porcentaje: 25 },
  { id: 'comida', nombre: 'Comida', porcentaje: 35 },
  { id: 'merienda', nombre: 'Merienda', porcentaje: 10 },
  { id: 'cena', nombre: 'Cena', porcentaje: 30 },
];

/** RN-16: objetivo de una comida (misma proporción para todos los nutrientes). */
export function objetivoComida(dia: ObjetivoMacros, porcentaje: number): ObjetivoMacros {
  const f = porcentaje / 100;
  return {
    kcal: dia.kcal * f,
    proteina: dia.proteina * f,
    grasa: dia.grasa * f,
    carbohidratos: dia.carbohidratos * f,
  };
}

export function validarReparto(reparto: ComidaReparto[]): boolean {
  const suma = reparto.reduce((s, c) => s + c.porcentaje, 0);
  return Math.abs(suma - 100) < 1e-9;
}

/** RN-17: restante nutriente a nutriente (puede ser negativo). */
export function restante(objetivo: ObjetivoMacros, consumido: ObjetivoMacros): ObjetivoMacros {
  return {
    kcal: objetivo.kcal - consumido.kcal,
    proteina: objetivo.proteina - consumido.proteina,
    grasa: objetivo.grasa - consumido.grasa,
    carbohidratos: objetivo.carbohidratos - consumido.carbohidratos,
  };
}

export type EstadoObjetivo = 'por_debajo' | 'en_rango' | 'por_encima';

/** RN-18: banda de ±10 %. */
export function estadoKcal(consumidas: number, objetivo: number): EstadoObjetivo {
  const r = consumidas / objetivo;
  if (r < 0.9) return 'por_debajo';
  if (r > 1.1) return 'por_encima';
  return 'en_rango';
}
