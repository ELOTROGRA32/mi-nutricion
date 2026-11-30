/**
 * Del perfil al objetivo nutricional explicado (NUT-04, CONF-01, D1).
 * Combina las reglas RN-10…RN-16 de objetivos.ts y produce el desglose del "¿por qué?".
 */
import {
  PAL,
  REPARTO_DEFECTO,
  bmrKatchMcArdle,
  bmrMifflin,
  calcularMacros,
  calcularObjetivoKcal,
  edadEn,
  pesoReferenciaProteina,
  type ComidaReparto,
  type ModoEntreno,
  type ObjetivoMacros,
  type PresetMacros,
  type Sexo,
  type TipoObjetivo,
} from './objetivos'

export type NivelFijo = keyof typeof PAL.fijo
export type NivelEntreno = keyof typeof PAL.entreno

export interface Perfil {
  sexo: Sexo
  fechaNacimiento: string // AAAA-MM-DD
  alturaCm: number
  pesoKg: number
  grasaPct?: number
  modoEntreno: ModoEntreno
  nivelActividad: NivelFijo | NivelEntreno
  tipo: TipoObjetivo
  ritmoPctSemana: number
  pesoObjetivoKg?: number
  preset: PresetMacros
  seguridad: { embarazo: boolean; lactancia: boolean; tca: boolean }
}

export interface OpcionActividad {
  id: string
  pal: number
  titulo: string
  descripcion: string
}

/** Opciones de actividad por modo (RN-11). */
export const OPCIONES_ACTIVIDAD: Record<ModoEntreno, OpcionActividad[]> = {
  fijo: [
    { id: 'sedentario', pal: PAL.fijo.sedentario, titulo: 'Sedentario', descripcion: 'Trabajo sentado, poco movimiento y sin ejercicio' },
    { id: 'ligero', pal: PAL.fijo.ligero, titulo: 'Ligero', descripcion: 'Trabajo sentado y caminar a diario, o ejercicio 1–2 días por semana' },
    { id: 'activo', pal: PAL.fijo.activo, titulo: 'Activo', descripcion: 'Trabajo de pie, o ejercicio 3–5 días por semana' },
    { id: 'muy_activo', pal: PAL.fijo.muy_activo, titulo: 'Muy activo', descripcion: 'Trabajo físico, o ejercicio intenso casi a diario' },
  ],
  entreno: [
    { id: 'sentado', pal: PAL.entreno.sentado, titulo: 'Sentado', descripcion: 'Trabajo sentado y poco movimiento fuera del ejercicio' },
    { id: 'de_pie_a_ratos', pal: PAL.entreno.de_pie_a_ratos, titulo: 'De pie a ratos', descripcion: 'Trabajo sentado, pero caminas o estás de pie parte del día' },
    { id: 'de_pie', pal: PAL.entreno.de_pie, titulo: 'De pie', descripcion: 'De pie o caminando gran parte del día' },
    { id: 'fisico', pal: PAL.entreno.fisico, titulo: 'Trabajo físico', descripcion: 'Cargar peso, obra, almacén…' },
  ],
}

export function palDe(perfil: Pick<Perfil, 'modoEntreno' | 'nivelActividad'>): number {
  const op = OPCIONES_ACTIVIDAD[perfil.modoEntreno].find((o) => o.id === perfil.nivelActividad)
  if (!op) throw new Error(`Nivel de actividad no válido para el modo ${perfil.modoEntreno}: ${perfil.nivelActividad}`)
  return op.pal
}

export interface LineaDesglose {
  concepto: string
  valor: string
  detalle?: string
}

export interface ObjetivoCalculado {
  edad: number
  formulaBmr: 'Mifflin-St Jeor' | 'Katch-McArdle'
  bmr: number
  pal: number
  tdee: number
  ajuste: number
  ritmoAplicado: number
  kgPorSemana: number
  semanasHastaObjetivo?: number
  macros: ObjetivoMacros
  proteinaGkg: number
  pesoReferenciaProteina: number
  grasaPct: number
  reparto: ComidaReparto[]
  avisos: string[]
}

const fmt = (v: number, d = 0) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })

/** Calcula el objetivo completo a partir del perfil (fecha "hoy" inyectable para las pruebas). */
export function calcularObjetivo(perfil: Perfil, hoy: Date = new Date()): ObjetivoCalculado {
  const edad = edadEn(new Date(perfil.fechaNacimiento + 'T12:00:00'), hoy)
  const usarKatch = perfil.grasaPct !== undefined && perfil.grasaPct > 3 && perfil.grasaPct < 60
  const bmr = usarKatch
    ? bmrKatchMcArdle(perfil.pesoKg, perfil.grasaPct!)
    : bmrMifflin(perfil.sexo, perfil.pesoKg, perfil.alturaCm, edad)
  const pal = palDe(perfil)
  const r = calcularObjetivoKcal({
    bmr,
    pal,
    tipo: perfil.tipo,
    ritmoPctSemana: perfil.tipo === 'mantener' ? 0 : perfil.ritmoPctSemana,
    pesoKg: perfil.pesoKg,
    seguridad: { edad, ...perfil.seguridad },
  })
  const macros = calcularMacros({ kcal: r.kcal, pesoKg: perfil.pesoKg, alturaCm: perfil.alturaCm, preset: perfil.preset })
  const pesoRef = pesoReferenciaProteina(perfil.pesoKg, perfil.alturaCm)
  const kgPorSemana = (r.ritmoAplicado / 100) * perfil.pesoKg
  let semanas: number | undefined
  if (perfil.pesoObjetivoKg && kgPorSemana > 0) {
    const dif = perfil.tipo === 'perder' ? perfil.pesoKg - perfil.pesoObjetivoKg : perfil.pesoObjetivoKg - perfil.pesoKg
    if (dif > 0) semanas = Math.ceil(dif / kgPorSemana)
  }
  const avisos = [...r.avisos]
  if (perfil.modoEntreno === 'entreno') {
    avisos.push(
      'Modo «según entrenamiento»: este objetivo no incluye el ejercicio. Cuando llegue el módulo de entrenamiento (fase 2), los días que entrenes subirá automáticamente. Mientras tanto, si entrenas a menudo, puedes usar el modo «fijo».',
    )
  }
  return {
    edad,
    formulaBmr: usarKatch ? 'Katch-McArdle' : 'Mifflin-St Jeor',
    bmr,
    pal,
    tdee: r.tdee,
    ajuste: r.ajuste,
    ritmoAplicado: r.ritmoAplicado,
    kgPorSemana,
    semanasHastaObjetivo: semanas,
    macros,
    proteinaGkg: macros.proteina / pesoRef,
    pesoReferenciaProteina: pesoRef,
    grasaPct: ((macros.grasa * 9) / macros.kcal) * 100,
    reparto: REPARTO_DEFECTO,
    avisos,
  }
}

/** Texto del "¿Por qué este objetivo?" (P-26). */
export function desglose(perfil: Perfil, o: ObjetivoCalculado): LineaDesglose[] {
  const lineas: LineaDesglose[] = [
    {
      concepto: 'Metabolismo basal',
      valor: `${fmt(o.bmr)} kcal`,
      detalle:
        o.formulaBmr === 'Mifflin-St Jeor'
          ? `Ecuación de Mifflin-St Jeor con ${o.edad} años, ${fmt(perfil.alturaCm)} cm y ${fmt(perfil.pesoKg, 1)} kg`
          : `Ecuación de Katch-McArdle con tu masa magra (${fmt(perfil.grasaPct!, 1)} % de grasa)`,
    },
    {
      concepto: 'Actividad diaria',
      valor: `× ${fmt(o.pal, 2)} → ${fmt(o.tdee)} kcal`,
      detalle:
        perfil.modoEntreno === 'fijo'
          ? 'Nivel de actividad física (FAO/OMS), incluye tu ejercicio habitual'
          : 'Nivel de actividad física (FAO/OMS) sin contar el ejercicio',
    },
  ]
  if (perfil.tipo !== 'mantener' && o.ajuste !== 0) {
    lineas.push({
      concepto: perfil.tipo === 'perder' ? 'Déficit para perder grasa' : 'Superávit para ganar músculo',
      valor: `${o.ajuste > 0 ? '+' : '−'}${fmt(Math.abs(o.ajuste))} kcal`,
      detalle: `${fmt(o.ritmoAplicado, 2)} % de tu peso por semana ≈ ${fmt(o.kgPorSemana, 2)} kg/semana`,
    })
  }
  lineas.push(
    { concepto: 'Objetivo diario', valor: `${fmt(o.macros.kcal)} kcal` },
    {
      concepto: 'Proteínas',
      valor: `${fmt(o.macros.proteina)} g`,
      detalle: `${fmt(o.proteinaGkg, 1)} g por kg${o.pesoReferenciaProteina !== perfil.pesoKg ? ` (sobre ${fmt(o.pesoReferenciaProteina, 1)} kg de referencia)` : ''}`,
    },
    { concepto: 'Grasas', valor: `${fmt(o.macros.grasa)} g`, detalle: `${fmt(o.grasaPct)} % de las kcal` },
    { concepto: 'Carbohidratos', valor: `${fmt(o.macros.carbohidratos)} g`, detalle: 'El resto de las kcal (totales, con fibra aparte)' },
  )
  return lineas
}

export const FUENTES_CALCULO =
  'Mifflin-St Jeor (Frankenfield 2005) · niveles de actividad FAO/OMS/UNU 2001 · ritmo 0,5–1 %/semana (Helms 2014) · proteína 1,6 g/kg (Morton 2018; ISSN 2017) · grasa 20–35 % (EFSA 2010).'

/** Validación de los datos del onboarding. Devuelve los errores por campo. */
export function validarPerfil(p: Partial<Perfil>, hoy: Date = new Date()): Record<string, string> {
  const e: Record<string, string> = {}
  if (!p.sexo) e.sexo = 'Elige una opción'
  if (!p.fechaNacimiento || Number.isNaN(Date.parse(p.fechaNacimiento))) e.fechaNacimiento = 'Fecha no válida'
  else {
    const edad = edadEn(new Date(p.fechaNacimiento + 'T12:00:00'), hoy)
    if (edad < 14 || edad > 100) e.fechaNacimiento = 'La edad debe estar entre 14 y 100 años'
  }
  if (!p.alturaCm || p.alturaCm < 120 || p.alturaCm > 230) e.alturaCm = 'Altura entre 120 y 230 cm'
  if (!p.pesoKg || p.pesoKg < 30 || p.pesoKg > 300) e.pesoKg = 'Peso entre 30 y 300 kg'
  if (p.grasaPct !== undefined && (p.grasaPct < 3 || p.grasaPct > 60)) e.grasaPct = 'Entre 3 % y 60 %'
  if (p.pesoObjetivoKg !== undefined && (p.pesoObjetivoKg < 30 || p.pesoObjetivoKg > 300)) e.pesoObjetivoKg = 'Peso entre 30 y 300 kg'
  if (p.tipo === 'perder' && p.pesoObjetivoKg && p.pesoKg && p.pesoObjetivoKg >= p.pesoKg)
    e.pesoObjetivoKg = 'Para perder grasa, el peso objetivo debe ser menor que el actual'
  if (p.tipo === 'ganar' && p.pesoObjetivoKg && p.pesoKg && p.pesoObjetivoKg <= p.pesoKg)
    e.pesoObjetivoKg = 'Para ganar, el peso objetivo debe ser mayor que el actual'
  return e
}
