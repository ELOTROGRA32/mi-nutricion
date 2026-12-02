/**
 * Importar un plan .md (IMP-01, fase 3 entrega 2): empareja cada alimento con la base (con memoria de
 * equivalencias), asigna cada comida del archivo a una de tus comidas y crea comidas planificadas
 * (no suman hasta marcarlas ✓). Sustituir o añadir al plan que ya hubiera; todo se deshace de una vez.
 */
import { normalizar } from '../core/busqueda'
import { macrosEntrada } from '../core/dia'
import { fechasPlan, type PlanMd, type ValoresMd } from '../core/importarMd'
import type { Nutrientes } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import { pesoRacion } from '../core/recetas'
import { cargarBaseAlimentos } from './alimentos'
import { ahoraISO, db, type Entrada, type NutricionDB } from './db'
import { calcularCantidad, eliminarEntradas, restaurarEntradas } from './diario'
import { recordarEquivalencias } from './equivalencias'
import { emparejarImportado, idComida, paresARecordar, type PropuestaImportada } from './importar'
import { leerReparto } from './perfil'
import { idsPlanificadas } from './planificadas'
import { recetaDeAlimento } from './recetas'
import { cantidadPara, propuestaValida } from './registroTexto'

export interface ComidaPreparada {
  clave: string
  /** Nombre tal como venía («Media mañana», «Post-entreno»). */
  nombreArchivo: string
  /** Tu comida a la que va (undefined: hay que elegirla). */
  comidaId?: string
  valores?: ValoresMd
  alimentos: PropuestaImportada[]
}

export interface DiaPreparado {
  clave: string
  titulo: string
  fecha?: string
  diaSemana?: number
  valores?: ValoresMd
  comidas: ComidaPreparada[]
}

export interface PlanPreparado {
  nombre?: string
  inicio?: string
  dias: DiaPreparado[]
}

/** Comida del archivo → una de tus comidas: nombre o sinónimo exacto y, si no, por cómo empieza («Comida (14:00)»). */
export function comidaDelArchivo(nombre: string, reparto: ComidaReparto[]): string | undefined {
  const directa = idComida(nombre, reparto)
  if (directa) return directa
  const limpio = nombre.replace(/\([^)]*\)/g, ' ').split(/\s+[-–—]\s+|:/)[0].trim()
  const porLimpio = idComida(limpio, reparto)
  if (porLimpio) return porLimpio
  const n = normalizar(limpio)
  const candidatas = [...reparto].sort((a, b) => b.nombre.length - a.nombre.length)
  return candidatas.find((c) => n.startsWith(normalizar(c.nombre) + ' '))?.id
}

/** Empareja todo el plan. Los nombres repetidos (el mismo alimento en 7 días) se buscan una sola vez. */
export async function prepararPlan(plan: PlanMd, nombre?: string, base: NutricionDB = db): Promise<PlanPreparado> {
  await cargarBaseAlimentos(base)
  const reparto = await leerReparto(base)
  const memo = new Map<string, ReturnType<typeof emparejarImportado>>()
  const emparejar = (n: string) => {
    const k = normalizar(n)
    if (!memo.has(k)) memo.set(k, emparejarImportado(n, base))
    return memo.get(k)!
  }
  let i = 0
  const dias = await Promise.all(
    plan.dias.map(async (d, di) => ({
      clave: `d${di}`,
      titulo: d.titulo,
      ...(d.fecha ? { fecha: d.fecha } : {}),
      ...(d.diaSemana ? { diaSemana: d.diaSemana } : {}),
      ...(d.valores ? { valores: d.valores } : {}),
      comidas: await Promise.all(
        d.comidas.map(async (c, ci) => ({
          clave: `d${di}c${ci}`,
          nombreArchivo: c.nombre,
          comidaId: comidaDelArchivo(c.nombre, reparto),
          ...(c.valores ? { valores: c.valores } : {}),
          alimentos: await Promise.all(
            c.alimentos.map(async (l) => {
              const { alimento, alternativas, estado } = await emparejar(l.nombre)
              const p: PropuestaImportada = {
                clave: `${i++}-${l.nombre}`,
                original: l.original,
                busqueda: l.nombre.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim(),
                nombreArchivo: l.nombre,
                alimento,
                alternativas,
                conocido: estado !== 'dudoso' && estado !== 'sin',
                porcion: l.porcion,
                estado,
                ...(l.valores ? { valores: l.valores } : {}),
                ...cantidadPara(l, alimento),
              }
              // «Receta: Lentejas: 1 ración» → gramos de una ración de tu receta.
              if (l.cantidad === undefined && l.porcion?.tipo === 'racion' && alimento) {
                const r = await recetaDeAlimento(alimento.id, base)
                const g = r ? pesoRacion(r) : undefined
                if (g) Object.assign(p, { cantidad: g * l.porcion.n, unidad: 'g', nota: `${l.porcion.n} × ración ≈ ${Math.round(g)} g` })
              }
              return p
            }),
          ),
        })),
      ),
    })),
  )
  return { ...(nombre ? { nombre } : {}), ...(plan.inicio ? { inicio: plan.inicio } : {}), dias }
}

/** Nutrientes calculados con la base de lo que ya está completo. */
export function nutrientesDe(ps: PropuestaImportada[]): Nutrientes[] {
  return ps.filter(propuestaValida).map((p) => calcularCantidad(p.alimento!, p.cantidad!, p.unidad).nutrientes)
}

export function kcalBase(ps: PropuestaImportada[]) {
  return nutrientesDe(ps).reduce(
    (s, n) => {
      const m = macrosEntrada(n)
      return { kcal: s.kcal + m.kcal, proteina: s.proteina + m.proteina, carbohidratos: s.carbohidratos + m.carbohidratos, grasa: s.grasa + m.grasa }
    },
    { kcal: 0, proteina: 0, carbohidratos: 0, grasa: 0 },
  )
}

/** Lo que falta para poder importar (vacío si está listo). */
export function problemasPlan(p: PlanPreparado): string[] {
  const r: string[] = []
  const pendientes = p.dias.flatMap((d) => d.comidas.flatMap((c) => c.alimentos)).filter((x) => !propuestaValida(x)).length
  if (pendientes) r.push(`${pendientes} alimento${pendientes === 1 ? '' : 's'} sin completar: elige el alimento o la cantidad, o quítalo.`)
  const sinComida = p.dias.flatMap((d) => d.comidas).filter((c) => !c.comidaId && c.alimentos.length).length
  if (sinComida) r.push(`${sinComida} comida${sinComida === 1 ? '' : 's'} sin asignar: elige a cuál de tus comidas va.`)
  if (!p.dias.some((d) => d.comidas.some((c) => c.alimentos.length))) r.push('No queda nada que importar.')
  return r
}

/** Fechas que ya tienen algo planificado (para preguntar si sustituir o añadir). */
export async function fechasConPlan(fechas: string[], base: NutricionDB = db): Promise<string[]> {
  const r: string[] = []
  for (const f of new Set(fechas)) if ((await idsPlanificadas(f, undefined, base)).length) r.push(f)
  return r
}

export interface PlanImportado {
  nuevas: string[]
  borradas: string[]
  dias: number
}

/** Crea las comidas planificadas. Con «sustituir», antes quita lo planificado de esos días (lo comido no se toca). */
export async function importarPlan(p: PlanPreparado, inicio: string, modo: 'anadir' | 'sustituir', base: NutricionDB = db): Promise<PlanImportado> {
  if (problemasPlan(p).length) throw new Error('Hay alimentos o comidas sin completar')
  const fechas = fechasPlan(p.dias, inicio)
  const borradas: string[] = []
  if (modo === 'sustituir') for (const f of new Set(fechas)) borradas.push(...(await idsPlanificadas(f, undefined, base)))
  const t = ahoraISO()
  const nuevas: Entrada[] = []
  const orden = new Map<string, number>()
  await base.transaction('rw', base.entradas, async () => {
    if (borradas.length) await eliminarEntradas(borradas, base)
    for (const [i, d] of p.dias.entries()) {
      for (const c of d.comidas) {
        for (const a of c.alimentos.filter(propuestaValida)) {
          const k = `${fechas[i]}|${c.comidaId}`
          if (!orden.has(k)) orden.set(k, await base.entradas.where({ fecha: fechas[i], comidaId: c.comidaId! }).count())
          const { gramos, nutrientes } = calcularCantidad(a.alimento!, a.cantidad!, a.unidad)
          const e: Entrada = {
            id: crypto.randomUUID(),
            fecha: fechas[i],
            comidaId: c.comidaId!,
            tipo: 'alimento',
            alimentoId: a.alimento!.id,
            nombre: a.alimento!.nombre,
            cantidad: a.cantidad!,
            unidad: a.unidad,
            gramos,
            nutrientes,
            estado: 'planificada',
            origen: 'importado',
            orden: orden.get(k)!,
            creadoEn: t,
            actualizadoEn: t,
          }
          orden.set(k, orden.get(k)! + 1)
          await base.entradas.add(e)
          nuevas.push(e)
        }
      }
    }
  })
  await recordarEquivalencias(paresARecordar(p.dias.flatMap((d) => d.comidas.flatMap((c) => c.alimentos))), base)
  return { nuevas: nuevas.map((e) => e.id), borradas, dias: new Set(fechas).size }
}

export async function deshacerPlan(r: PlanImportado, base: NutricionDB = db): Promise<void> {
  await eliminarEntradas(r.nuevas, base)
  await restaurarEntradas(r.borradas, base)
}
