/**
 * Lista de la compra (PLA-05, IMP-03 lista; fase 3 entrega 4). La lista se calcula en cada momento a partir
 * de lo planificado en el rango elegido (por eso «se actualiza sola»); lo que se guarda es el rango,
 * las marcas (comprado / ya lo tengo) y los elementos sueltos, en `ajustes` (sin cambio de esquema,
 * entra en la copia de seguridad).
 */
import { seccionDe, seccionEscrita, sumarCompra, type ElementoCompra, type ElementoSuelto, type EstadoCompra, type LineaCompra, type MarcaCompra } from '../core/compra'
import { sumarDias } from '../core/fechas'
import type { ElementoListaMd } from '../core/importarMd'
import { pesoBase } from '../core/recetas'
import { cargarBaseAlimentos } from './alimentos'
import { db, type Alimento, type NutricionDB } from './db'
import { emparejarImportado } from './importar'
import { recetaDeAlimento } from './recetas'

export interface EstadoLista {
  desde?: string
  hasta?: string
  marcas: Record<string, MarcaCompra>
  sueltos: ElementoSuelto[]
}

const CLAVE = 'compra'

export async function leerEstadoLista(base: NutricionDB = db): Promise<EstadoLista> {
  const v = (await base.ajustes.get(CLAVE))?.valor as Partial<EstadoLista> | undefined
  return { ...(v?.desde ? { desde: v.desde, hasta: v.hasta } : {}), marcas: v?.marcas ?? {}, sueltos: v?.sueltos ?? [] }
}

/** Cambia el estado leyendo lo guardado en la misma transacción (dos toques seguidos no se pisan). */
async function cambiar(f: (e: EstadoLista) => EstadoLista | void, base: NutricionDB): Promise<EstadoLista> {
  let anterior!: EstadoLista
  await base.transaction('rw', base.ajustes, async () => {
    anterior = await leerEstadoLista(base)
    const copia: EstadoLista = structuredClone(anterior)
    await base.ajustes.put({ clave: CLAVE, valor: f(copia) ?? copia })
  })
  return anterior
}

/** Para deshacer: vuelve a dejar el estado como estaba. */
export async function restaurarEstadoLista(e: EstadoLista, base: NutricionDB = db): Promise<void> {
  await base.ajustes.put({ clave: CLAVE, valor: e })
}

/** Rango de la lista; por defecto, de hoy a 6 días después. */
export function rangoLista(e: EstadoLista, hoy: string): { desde: string; hasta: string } {
  return e.desde && e.hasta ? { desde: e.desde, hasta: e.hasta } : { desde: hoy, hasta: sumarDias(hoy, 6) }
}

export async function guardarRangoLista(desde: string, hasta: string, base: NutricionDB = db): Promise<void> {
  await cambiar((e) => ({ ...e, desde, hasta }), base)
}

// ── Lo que pide el plan ────────────────────────────────────────────────────

/** Líneas de lo planificado entre dos fechas; las recetas, desglosadas en sus ingredientes. */
export async function lineasDelPlan(desde: string, hasta: string, base: NutricionDB = db): Promise<LineaCompra[]> {
  const es = (await base.entradas.where('fecha').between(desde, hasta, true, true).toArray()).filter((e) => !e.borradoEn && e.estado === 'planificada')
  const alimentos = new Map<string, Alimento | undefined>()
  const alimento = async (id: string) => {
    if (!alimentos.has(id)) alimentos.set(id, await base.alimentos.get(id))
    return alimentos.get(id)
  }
  const r: LineaCompra[] = []
  const anadir = async (l: { alimentoId?: string; nombre: string; unidad: 'g' | 'ml'; cantidad: number; gramos: number }, profundidad: number): Promise<void> => {
    const receta = l.alimentoId && profundidad < 3 ? await recetaDeAlimento(l.alimentoId, base) : undefined
    const peso = receta ? pesoBase(receta) : 0
    if (receta && peso > 0) {
      const f = l.gramos / peso
      for (const i of receta.ingredientes) await anadir({ ...i, cantidad: i.cantidad * f, gramos: i.gramos * f }, profundidad + 1)
      return
    }
    const a = l.alimentoId ? await alimento(l.alimentoId) : undefined
    r.push({ ...(l.alimentoId ? { alimentoId: l.alimentoId } : {}), nombre: l.nombre, ...(a?.grupo ? { grupo: a.grupo } : {}), unidad: l.unidad, cantidad: l.cantidad, gramos: l.gramos })
  }
  for (const e of es) await anadir(e, 0)
  return r
}

export async function datosLista(hoy: string, base: NutricionDB = db): Promise<{ desde: string; hasta: string; elementos: ElementoCompra[]; estado: EstadoLista }> {
  const estado = await leerEstadoLista(base)
  const { desde, hasta } = rangoLista(estado, hoy)
  return { desde, hasta, elementos: sumarCompra(await lineasDelPlan(desde, hasta, base)), estado }
}

// ── Marcar ─────────────────────────────────────────────────────────────────

/**
 * Marca (o desmarca con null) un elemento. En los del plan se guarda la cantidad de ese momento:
 * si luego el plan pide más, vuelve a pendiente con lo que falta. Devuelve el estado anterior (deshacer).
 */
export async function marcarElemento(clave: string, estado: EstadoCompra | null, cantidad?: number, base: NutricionDB = db): Promise<EstadoLista> {
  return cambiar((e) => {
    const suelto = e.sueltos.find((s) => s.id === clave)
    if (suelto) {
      if (estado) suelto.estado = estado
      else delete suelto.estado
      return
    }
    if (estado) e.marcas[clave] = { estado, ...(cantidad !== undefined ? { cantidad } : {}) }
    else delete e.marcas[clave]
  }, base)
}

/** Desmarca todo (para empezar la compra de la semana siguiente). */
export async function desmarcarTodo(base: NutricionDB = db): Promise<EstadoLista> {
  return cambiar((e) => {
    e.marcas = {}
    for (const s of e.sueltos) delete s.estado
  }, base)
}

/** Quita los sueltos ya comprados (los del plan se van solos al cambiar el plan o el rango). */
export async function quitarSueltosComprados(base: NutricionDB = db): Promise<EstadoLista> {
  return cambiar((e) => {
    e.sueltos = e.sueltos.filter((s) => s.estado !== 'comprado')
  }, base)
}

// ── Sueltos ────────────────────────────────────────────────────────────────

/** Sección automática de un nombre suelto: la de su alimento en la base (aunque sea dudoso, la sección suele coincidir); si no, «Otros». */
async function seccionAutomatica(nombre: string, base: NutricionDB): Promise<string> {
  await cargarBaseAlimentos(base)
  const { alimento, estado } = await emparejarImportado(nombre, base)
  return alimento && estado !== 'sin' ? seccionDe(alimento.grupo, alimento.nombre) : seccionDe(undefined, nombre)
}

export async function anadirSuelto(s: { nombre: string; cantidad?: string; seccion?: string }, base: NutricionDB = db): Promise<ElementoSuelto> {
  const nombre = s.nombre.trim()
  if (!nombre) throw new Error('Escribe qué quieres añadir')
  const nuevo: ElementoSuelto = { id: `s-${crypto.randomUUID()}`, nombre, seccion: s.seccion || (await seccionAutomatica(nombre, base)), ...(s.cantidad?.trim() ? { cantidad: s.cantidad.trim() } : {}) }
  await cambiar((e) => {
    e.sueltos.push(nuevo)
  }, base)
  return nuevo
}

export async function quitarSuelto(id: string, base: NutricionDB = db): Promise<EstadoLista> {
  return cambiar((e) => {
    e.sueltos = e.sueltos.filter((s) => s.id !== id)
  }, base)
}

/** Importa una lista .md como elementos sueltos (con su sección y lo ya marcado). Devuelve el estado anterior. */
export async function importarLista(lista: ElementoListaMd[], base: NutricionDB = db): Promise<{ anterior: EstadoLista; anadidos: number }> {
  const nuevos: ElementoSuelto[] = []
  for (const x of lista) {
    const cantidad = x.cantidad !== undefined && x.unidad ? `${String(Math.round(x.cantidad * 10) / 10).replace('.', ',')} ${x.unidad}` : x.nota
    nuevos.push({
      id: `s-${crypto.randomUUID()}`,
      nombre: x.nombre,
      seccion: x.seccion ? seccionEscrita(x.seccion) : await seccionAutomatica(x.nombre, base),
      ...(cantidad ? { cantidad } : {}),
      ...(x.hecho ? { estado: 'comprado' as const } : {}),
    })
  }
  const anterior = await cambiar((e) => {
    e.sueltos.push(...nuevos)
  }, base)
  return { anterior, anadidos: nuevos.length }
}

