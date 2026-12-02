/**
 * Lo habitual en 2 toques (entrega 7): favoritos con su cantidad (ALI-06), recientes con la
 * cantidad habitual (ALI-08) y comidas habituales guardadas (REC-04, manual).
 */
import { macrosEntrada } from '../core/dia'
import { sumarDias } from '../core/fechas'
import { esLiquido } from '../core/referencias'
import { claveGrupo, detectarRepetidas, puntuarSugerencias, VENTANA_REPETIDAS, VENTANA_SUGERENCIAS, type ComidaRepetida, type UsoDiario } from '../core/sugerencias'
import { ahoraISO, db, type Alimento, type ComidaHabitual, type Entrada, type Favorito, type NutricionDB } from './db'
import { anadirEntrada, cantidadHabitual, entradasDelDia, type Destino } from './diario'

export const unidadPorDefecto = (a: Alimento): 'g' | 'ml' => (a.base === '100ml' || esLiquido(a.nombre, a.grupo) ? 'ml' : 'g')

/** Alimento con la cantidad propuesta para añadirlo con un toque. */
export interface Sugerencia {
  alimento: Alimento
  cantidad: number
  unidad: 'g' | 'ml'
  favoritoId?: string
}

// ── Favoritos ──
async function favoritoDe(alimentoId: string, base: NutricionDB): Promise<Favorito | undefined> {
  return (await base.favoritos.toArray()).find((f) => f.tipo === 'alimento' && f.refId === alimentoId && !f.borradoEn)
}

export async function esFavorito(alimentoId: string, base: NutricionDB = db): Promise<boolean> {
  return !!(await favoritoDe(alimentoId, base))
}

/** Marca o desmarca como favorito guardando la cantidad actual. Devuelve si queda marcado. */
export async function alternarFavorito(alimento: Alimento, cantidad: number, unidad: 'g' | 'ml', base: NutricionDB = db): Promise<boolean> {
  const f = await favoritoDe(alimento.id, base)
  const t = ahoraISO()
  if (f) {
    await base.favoritos.update(f.id, { borradoEn: t, actualizadoEn: t })
    return false
  }
  await base.favoritos.add({ id: crypto.randomUUID(), tipo: 'alimento', refId: alimento.id, gramos: cantidad, unidad, orden: await base.favoritos.count(), creadoEn: t, actualizadoEn: t })
  return true
}

export async function quitarFavorito(id: string, base: NutricionDB = db): Promise<void> {
  await base.favoritos.update(id, { borradoEn: ahoraISO() })
}
export async function restaurarFavorito(id: string, base: NutricionDB = db): Promise<void> {
  await base.favoritos.update(id, { borradoEn: undefined })
}

export async function listarFavoritos(base: NutricionDB = db): Promise<Sugerencia[]> {
  const favs = (await base.favoritos.orderBy('orden').toArray()).filter((f) => f.tipo === 'alimento' && !f.borradoEn)
  const alimentos = await base.alimentos.bulkGet(favs.map((f) => f.refId))
  const r: Sugerencia[] = []
  favs.forEach((f, i) => {
    const a = alimentos[i]
    if (a && !a.borradoEn) r.push({ alimento: a, cantidad: f.gramos, unidad: f.unidad ?? 'g', favoritoId: f.id })
  })
  return r
}

// ── Recientes ──
/** Últimos alimentos distintos usados; primero los de esa comida. Con la cantidad habitual (RN-43). */
export async function recientes(comidaId: string, limite = 8, base: NutricionDB = db): Promise<Sugerencia[]> {
  const usos = (await base.usos.toArray()).sort((a, b) => b.fechaHora.localeCompare(a.fechaHora)).slice(0, 300)
  const orden: string[] = []
  for (const u of [...usos.filter((x) => x.comidaId === comidaId), ...usos]) {
    if (!orden.includes(u.alimentoId)) orden.push(u.alimentoId)
    if (orden.length >= limite * 2) break
  }
  const alimentos = await base.alimentos.bulkGet(orden)
  const r: Sugerencia[] = []
  for (const a of alimentos) {
    if (!a || a.borradoEn || r.length >= limite) continue
    const h = await cantidadHabitual(a.id, comidaId, base)
    r.push({ alimento: a, cantidad: h ?? 100, unidad: unidadPorDefecto(a) })
  }
  return r
}

/** Añade una sugerencia (favorito o reciente) con su cantidad, sin pasar por la ficha. */
export function anadirSugerencia(s: Sugerencia, destino: Destino, origen: 'favorito' | 'reciente' | 'sugerido', base: NutricionDB = db): Promise<Entrada> {
  return anadirEntrada({ alimento: s.alimento, cantidad: s.cantidad, unidad: s.unidad, comidaId: destino.comidaId, fecha: destino.fecha, origen, plan: destino.plan }, base)
}

// ── Comidas habituales ──
export async function guardarComidaHabitual(nombre: string, fecha: string, comidaId: string, base: NutricionDB = db, soloAlimentos?: string[]): Promise<ComidaHabitual> {
  const entradas = (await entradasDelDia(fecha, base))
    .filter((e) => e.comidaId === comidaId && e.estado === 'comida' && (!soloAlimentos || (!!e.alimentoId && soloAlimentos.includes(e.alimentoId))))
    .sort((a, b) => a.orden - b.orden)
  if (entradas.length === 0) throw new Error('La comida está vacía')
  const t = ahoraISO()
  const c: ComidaHabitual = {
    id: crypto.randomUUID(),
    nombre: nombre.trim() || 'Comida habitual',
    comidaSugerida: comidaId,
    items: entradas.map((e) => ({ tipo: e.tipo, alimentoId: e.alimentoId, nombre: e.nombre, cantidad: e.cantidad, unidad: e.unidad, gramos: e.gramos, nutrientes: e.nutrientes })),
    orden: await base.habituales.count(),
    creadoEn: t,
    actualizadoEn: t,
  }
  await base.habituales.add(c)
  return c
}

export async function listarHabituales(base: NutricionDB = db): Promise<ComidaHabitual[]> {
  return (await base.habituales.orderBy('orden').toArray()).filter((c) => !c.borradoEn)
}

export const kcalHabitual = (c: ComidaHabitual) => c.items.reduce((s, i) => s + macrosEntrada(i.nutrientes).kcal, 0)

/** Añade todos los elementos de una comida habitual. Devuelve las ids nuevas (para deshacer). */
export async function anadirHabitual(id: string, destino: Destino, base: NutricionDB = db): Promise<string[]> {
  const c = await base.habituales.get(id)
  if (!c) return []
  const t = ahoraISO()
  const ids: string[] = []
  await base.transaction('rw', base.entradas, base.usos, async () => {
    let orden = await base.entradas.where({ fecha: destino.fecha, comidaId: destino.comidaId }).count()
    for (const i of c.items) {
      const nid = crypto.randomUUID()
      await base.entradas.add({ id: nid, fecha: destino.fecha, comidaId: destino.comidaId, tipo: i.tipo, alimentoId: i.alimentoId, nombre: i.nombre, cantidad: i.cantidad, unidad: i.unidad, gramos: i.gramos, nutrientes: i.nutrientes, estado: destino.plan ? 'planificada' : 'comida', origen: 'habitual', orden: orden++, creadoEn: t, actualizadoEn: t })
      if (i.alimentoId && !destino.plan) await base.usos.add({ alimentoId: i.alimentoId, comidaId: destino.comidaId, fechaHora: t, gramos: i.gramos })
      ids.push(nid)
    }
  })
  return ids
}

export async function eliminarHabitual(id: string, base: NutricionDB = db): Promise<void> {
  await base.habituales.update(id, { borradoEn: ahoraISO() })
}
export async function restaurarHabitual(id: string, base: NutricionDB = db): Promise<void> {
  await base.habituales.update(id, { borradoEn: undefined })
}

// ── Sugerencias por comida y día de la semana (ALI-08, RN-44) ──
async function usosDiario(desde: string, hasta: string, base: NutricionDB): Promise<UsoDiario[]> {
  const es = await base.entradas.where('fecha').between(desde, hasta, true, true).toArray()
  return es.filter((e) => !e.borradoEn && e.estado === 'comida' && e.alimentoId).map((e) => ({ alimentoId: e.alimentoId!, comidaId: e.comidaId, fecha: e.fecha }))
}

/** Lo que sueles comer en esa comida ese día de la semana, sin lo que ya está apuntado en ella. */
export async function sugeridos(destino: Destino, limite = 6, base: NutricionDB = db): Promise<Sugerencia[]> {
  const usos = await usosDiario(sumarDias(destino.fecha, -VENTANA_SUGERENCIAS), destino.fecha, base)
  const yaEstan = new Set(usos.filter((u) => u.fecha === destino.fecha && u.comidaId === destino.comidaId).map((u) => u.alimentoId))
  const top = puntuarSugerencias(usos, destino.comidaId, destino.fecha, limite + yaEstan.size).filter((t) => !yaEstan.has(t.alimentoId)).slice(0, limite)
  const alimentos = await base.alimentos.bulkGet(top.map((t) => t.alimentoId))
  const r: Sugerencia[] = []
  for (const a of alimentos) {
    if (!a || a.borradoEn) continue
    const h = await cantidadHabitual(a.id, destino.comidaId, base)
    r.push({ alimento: a, cantidad: h ?? 100, unidad: unidadPorDefecto(a) })
  }
  return r
}

// ── Propuesta de guardar una comida que repites (REC-04, RN-45) ──
const CLAVE_RECHAZOS = 'habituales.rechazos'

export interface PropuestaHabitual extends ComidaRepetida {
  nombres: string[]
}

async function leerRechazos(base: NutricionDB): Promise<Record<string, string>> {
  return ((await base.ajustes.get(CLAVE_RECHAZOS))?.valor as Record<string, string> | undefined) ?? {}
}

/** La comida repetida (≥ 2 alimentos, ≥ 3 veces en 30 días) que aún no está guardada ni rechazada hace < 30 días. */
export async function propuestaHabitual(comidaId: string, hoy: string, base: NutricionDB = db): Promise<PropuestaHabitual | undefined> {
  const usos = await usosDiario(sumarDias(hoy, -VENTANA_REPETIDAS), hoy, base)
  const rechazos = await leerRechazos(base)
  const guardadas = new Set((await listarHabituales(base)).map((c) => claveGrupo(c.comidaSugerida, c.items.filter((i) => i.alimentoId).map((i) => i.alimentoId!))))
  const limite = sumarDias(hoy, -VENTANA_REPETIDAS)
  const g = detectarRepetidas(usos, hoy).find((x) => x.comidaId === comidaId && !guardadas.has(x.clave) && !(rechazos[x.clave] && rechazos[x.clave] > limite))
  if (!g) return undefined
  // En el orden en que se apuntaron la última vez.
  const orden = (await entradasDelDia(g.ultimaFecha, base)).filter((e) => e.comidaId === comidaId).sort((a, b) => a.orden - b.orden).map((e) => e.alimentoId)
  const ids = [...g.alimentoIds].sort((a, b) => orden.indexOf(a) - orden.indexOf(b))
  const alimentos = await base.alimentos.bulkGet(ids)
  return { ...g, alimentoIds: ids, nombres: alimentos.map((a, i) => a?.nombre ?? ids[i]) }
}

export const nombrePropuesta = (p: PropuestaHabitual) => (p.nombres.length > 3 ? `${p.nombres.slice(0, 3).join(' + ')}…` : p.nombres.join(' + '))

export async function aceptarPropuesta(p: PropuestaHabitual, nombre: string, base: NutricionDB = db): Promise<ComidaHabitual> {
  return guardarComidaHabitual(nombre, p.ultimaFecha, p.comidaId, base, p.alimentoIds)
}

/** «No, gracias»: no se vuelve a proponer en 30 días. */
export async function rechazarPropuesta(p: PropuestaHabitual, hoy: string, base: NutricionDB = db): Promise<void> {
  const r = await leerRechazos(base)
  r[p.clave] = hoy
  await base.ajustes.put({ clave: CLAVE_RECHAZOS, valor: r })
}

export async function deshacerRechazo(p: PropuestaHabitual, base: NutricionDB = db): Promise<void> {
  const r = await leerRechazos(base)
  delete r[p.clave]
  await base.ajustes.put({ clave: CLAVE_RECHAZOS, valor: r })
}
