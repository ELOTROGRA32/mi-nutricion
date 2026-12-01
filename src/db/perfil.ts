/**
 * Perfil del usuario y versiones del objetivo (CONF-01, NUT-04, RN-14).
 */
import { REPARTO_DEFECTO, validarReparto, type ComidaReparto } from '../core/objetivos'
import { calcularObjetivo, type ObjetivoCalculado, type Perfil } from '../core/plan'
import { REASIGNACION_DEFECTO, type ConfigReasignacion } from '../core/reasignacion'
import { ahoraISO, db, type NutricionDB, type Objetivo } from './db'

const CLAVE_PERFIL = 'perfil'
const CLAVE_REPARTO = 'reparto'
export const FIBRA_OBJETIVO_G = 25 // EFSA (RN-30)

export function fechaISO(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dia}`
}

export async function leerPerfil(base: NutricionDB = db): Promise<Perfil | undefined> {
  return (await base.ajustes.get(CLAVE_PERFIL))?.valor as Perfil | undefined
}

export async function leerReparto(base: NutricionDB = db): Promise<ComidaReparto[]> {
  return ((await base.ajustes.get(CLAVE_REPARTO))?.valor as ComidaReparto[] | undefined) ?? REPARTO_DEFECTO
}

/** Objetivo vigente en una fecha: la versión más reciente con vigenteDesde ≤ fecha. */
export async function objetivoVigente(fecha: string = fechaISO(), base: NutricionDB = db): Promise<Objetivo | undefined> {
  const candidatos = await base.objetivos.where('vigenteDesde').belowOrEqual(fecha).toArray()
  return candidatos.filter((o) => !o.borradoEn).sort((a, b) => (a.vigenteDesde < b.vigenteDesde ? 1 : a.vigenteDesde > b.vigenteDesde ? -1 : b.creadoEn.localeCompare(a.creadoEn)))[0]
}

export async function historialObjetivos(base: NutricionDB = db): Promise<Objetivo[]> {
  return (await base.objetivos.orderBy('vigenteDesde').reverse().toArray()).filter((o) => !o.borradoEn)
}

function objetivoDesdeCalculo(calc: ObjetivoCalculado, perfil: Perfil, vigenteDesde: string): Objetivo {
  const t = ahoraISO()
  return {
    id: `obj-${vigenteDesde}`,
    vigenteDesde,
    kcal: calc.macros.kcal,
    proteina: calc.macros.proteina,
    grasa: calc.macros.grasa,
    carbohidratos: calc.macros.carbohidratos,
    fibra: FIBRA_OBJETIVO_G,
    preset: perfil.preset,
    personalizado: false,
    origen: 'calculo',
    desglose: {
      formula: calc.formulaBmr,
      bmr: calc.bmr,
      pal: calc.pal,
      tdee: calc.tdee,
      ajuste: calc.ajuste,
      ritmo: calc.ritmoAplicado,
    },
    creadoEn: t,
    actualizadoEn: t,
  }
}

/**
 * Guarda el perfil y una nueva versión del objetivo calculado, vigente desde hoy.
 * Si ya hay una versión con la misma fecha, se sustituye (un objetivo por día).
 */
export async function guardarPerfil(perfil: Perfil, hoy: Date = new Date(), base: NutricionDB = db): Promise<Objetivo> {
  const calc = calcularObjetivo(perfil, hoy)
  const obj = objetivoDesdeCalculo(calc, perfil, fechaISO(hoy))
  await base.transaction('rw', base.ajustes, base.objetivos, async () => {
    await base.ajustes.put({ clave: CLAVE_PERFIL, valor: perfil })
    await base.objetivos.put(obj)
  })
  return obj
}

/** Ajuste manual de kcal y macros (el objetivo queda marcado como personalizado). */
export async function guardarObjetivoManual(
  valores: { kcal: number; proteina: number; grasa: number; carbohidratos: number; fibra?: number },
  hoy: Date = new Date(),
  base: NutricionDB = db,
): Promise<Objetivo> {
  const previo = await objetivoVigente(fechaISO(hoy), base)
  const t = ahoraISO()
  const obj: Objetivo = {
    ...(previo ?? { fibra: FIBRA_OBJETIVO_G, preset: 'equilibrado', creadoEn: t }),
    ...valores,
    id: `obj-${fechaISO(hoy)}`,
    vigenteDesde: fechaISO(hoy),
    personalizado: true,
    origen: 'manual',
    actualizadoEn: t,
  } as Objetivo
  await base.objetivos.put(obj)
  return obj
}

// ── Reasignación automática entre comidas (NUT-06) ──
const CLAVE_REASIGNACION = 'reasignacion'

export async function leerReasignacion(base: NutricionDB = db): Promise<ConfigReasignacion> {
  return ((await base.ajustes.get(CLAVE_REASIGNACION))?.valor as ConfigReasignacion | undefined) ?? REASIGNACION_DEFECTO
}

export async function guardarReasignacion(config: ConfigReasignacion, base: NutricionDB = db): Promise<void> {
  await base.ajustes.put({ clave: CLAVE_REASIGNACION, valor: config })
}

/** Guarda el reparto de comidas (nombres, orden y %). Debe sumar 100 %. */
export async function guardarReparto(reparto: ComidaReparto[], base: NutricionDB = db): Promise<void> {
  if (!validarReparto(reparto)) throw new Error('El reparto debe sumar 100 %')
  if (reparto.some((c) => !c.nombre.trim())) throw new Error('Todas las comidas necesitan nombre')
  await base.ajustes.put({ clave: CLAVE_REPARTO, valor: reparto.map((c) => ({ ...c, nombre: c.nombre.trim() })) })
}

/** ¿Hay alimentos registrados en esa comida (cualquier día)? Si los hay, no se puede quitar. */
export async function comidaTieneEntradas(comidaId: string, base: NutricionDB = db): Promise<boolean> {
  return (await base.entradas.filter((e) => e.comidaId === comidaId && !e.borradoEn).count()) > 0
}
