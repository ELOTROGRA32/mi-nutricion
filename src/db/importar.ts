/**
 * Importar .md (IMP-02 recetas, IMP-03 objetivos y alimentos): empareja con la base, prepara la vista previa,
 * crea lo confirmado y permite deshacerlo entero. Recuerda las equivalencias elegidas (IMP-06).
 */
import { normalizar } from '../core/busqueda'
import { validarEtiqueta, type DatosEtiqueta } from '../core/etiqueta'
import { completarObjetivos, type LineaAlimentoMd, type ObjetivosMd, type RecetaMd, type ValoresMd } from '../core/importarMd'
import type { ComidaReparto } from '../core/objetivos'
import { cargarBaseAlimentos, crearAlimentoPropio, invalidarIndice } from './alimentos'
import { db, type Alimento, type NutricionDB, type Objetivo } from './db'
import { equivalenciaDe, recordarEquivalencias } from './equivalencias'
import { fechaISO, guardarObjetivoManual, guardarReparto, leerReparto } from './perfil'
import { eliminarReceta, guardarReceta, ingredienteDe, listarRecetas, validarReceta } from './recetas'
import { cantidadPara, emparejarNombre, propuestaValida, type Propuesta } from './registroTexto'

// ── Emparejar ──────────────────────────────────────────────────────────────

export type EstadoEmparejado = 'recordado' | 'exacto' | 'conocido' | 'dudoso' | 'sin'

export interface PropuestaImportada extends Propuesta {
  /** Nombre tal cual venía en el archivo (para recordar la equivalencia). */
  nombreArchivo: string
  valores?: ValoresMd
  estado: EstadoEmparejado
}

/** Memoria de equivalencias → nombre idéntico en la base → buscador (prefiere lo que más usas). */
/**
 * Búsquedas cada vez más amplias para nombres largos de los chats («Lentejas pardinas (crudo)»): el nombre entero,
 * sin lo que va entre paréntesis y quitando palabras del final (el buscador exige todas las palabras).
 */
export function busquedasPara(nombre: string): string[] {
  const conParentesis = nombre.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
  const sin = nombre.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const lista = [conParentesis, sin]
  const p = sin.split(' ')
  for (let n = p.length - 1; n >= 1; n--) lista.push(p.slice(0, n).join(' '))
  return [...new Set(lista.filter((x) => x && !/^(de|del|con|en|la|el)$/i.test(x)))]
}

export async function emparejarImportado(nombre: string, base: NutricionDB = db): Promise<{ alimento?: Alimento; alternativas: Alimento[]; estado: EstadoEmparejado }> {
  const recordado = await equivalenciaDe(nombre, base)
  let r: Awaited<ReturnType<typeof emparejarNombre>> = { alternativas: [], conocido: false }
  let amplia = false
  for (const [i, q] of busquedasPara(nombre).entries()) {
    r = await emparejarNombre(q, base)
    amplia = i > 1
    if (r.alimento) break
  }
  if (recordado) return { alimento: recordado, alternativas: [recordado, ...r.alternativas.filter((a) => a.id !== recordado.id)].slice(0, 6), estado: 'recordado' }
  const exacto = (await base.alimentos.where('nombreNormalizado').equals(normalizar(nombre)).toArray()).find((a) => !a.oculto && !a.borradoEn)
  if (exacto) return { alimento: exacto, alternativas: [exacto, ...r.alternativas.filter((a) => a.id !== exacto.id)].slice(0, 6), estado: 'exacto' }
  if (!r.alimento) return { alternativas: [], estado: 'sin' }
  return { alimento: r.alimento, alternativas: r.alternativas, estado: r.conocido && !amplia ? 'conocido' : 'dudoso' }
}

export async function propuestaDe(l: LineaAlimentoMd, i: number, base: NutricionDB = db): Promise<PropuestaImportada> {
  const { alimento, alternativas, estado } = await emparejarImportado(l.nombre, base)
  return {
    clave: `${i}-${l.nombre}`,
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
}

/** Equivalencias que merece la pena recordar: lo elegido cuando el nombre del archivo no es el de la base. */
export function paresARecordar(ps: PropuestaImportada[]) {
  return ps.filter((p) => propuestaValida(p) && p.alimento!.nombreNormalizado !== normalizar(p.nombreArchivo)).map((p) => ({ nombre: p.nombreArchivo, alimentoId: p.alimento!.id }))
}

// ── Recetas (IMP-02) ───────────────────────────────────────────────────────

export interface RecetaPreparada {
  clave: string
  nombre: string
  raciones?: number
  pesoFinalG?: number
  pasos?: string
  ingredientes: PropuestaImportada[]
  /** Ya tienes una receta con ese nombre (se creará otra). */
  repetida: boolean
}

export async function prepararRecetas(recetas: RecetaMd[], base: NutricionDB = db): Promise<RecetaPreparada[]> {
  await cargarBaseAlimentos(base)
  const existentes = new Set((await listarRecetas(base)).map((r) => r.nombreNormalizado))
  return Promise.all(
    recetas.map(async (r, i) => ({
      clave: `${i}-${r.nombre}`,
      nombre: r.nombre,
      raciones: r.raciones,
      pesoFinalG: r.pesoFinalG,
      pasos: r.pasos,
      repetida: existentes.has(normalizar(r.nombre)),
      ingredientes: await Promise.all(r.ingredientes.map((l, j) => propuestaDe(l, j, base))),
    })),
  )
}

export function datosDe(r: RecetaPreparada) {
  return {
    nombre: r.nombre.trim(),
    ingredientes: r.ingredientes.filter(propuestaValida).map((p) => ingredienteDe(p.alimento!, p.cantidad!, p.unidad)),
    ...(r.pesoFinalG ? { pesoFinalG: r.pesoFinalG } : {}),
    ...(r.raciones ? { raciones: r.raciones } : {}),
    ...(r.pasos ? { pasos: r.pasos } : {}),
  }
}

/** Lista de lo que falta para poder importar esta receta (vacía si está lista). */
export function problemasReceta(r: RecetaPreparada): string[] {
  const p: string[] = []
  const pendientes = r.ingredientes.filter((x) => !propuestaValida(x)).length
  if (pendientes) p.push(`${pendientes} ingrediente${pendientes === 1 ? '' : 's'} sin completar: elige el alimento o la cantidad, o quítalo.`)
  p.push(...Object.values(validarReceta(datosDe(r))))
  return [...new Set(p)]
}

/** Crea las recetas y recuerda las equivalencias. Devuelve las ids (para deshacer). */
export async function importarRecetas(rs: RecetaPreparada[], base: NutricionDB = db): Promise<string[]> {
  if (rs.some((r) => problemasReceta(r).length)) throw new Error('Hay recetas sin completar')
  const ids: string[] = []
  for (const r of rs) ids.push((await guardarReceta(datosDe(r), undefined, base)).id)
  await recordarEquivalencias(rs.flatMap((r) => paresARecordar(r.ingredientes)), base)
  return ids
}

export async function deshacerRecetas(ids: string[], base: NutricionDB = db): Promise<void> {
  for (const id of ids) await eliminarReceta(id, base)
}

// ── Objetivos (IMP-03) ─────────────────────────────────────────────────────

/** Nombres de comida del archivo → ids de tus comidas (sinónimos habituales). */
const SINONIMOS_COMIDA: Record<string, string[]> = {
  desayuno: ['desayuno'],
  media_manana: ['media manana', 'almuerzo de media manana', 'tentempie', 'snack manana', 'medio dia'],
  comida: ['comida', 'almuerzo'],
  merienda: ['merienda', 'snack', 'tentempie tarde'],
  cena: ['cena'],
}

export function idComida(nombre: string, reparto: ComidaReparto[]): string | undefined {
  const n = normalizar(nombre)
  const directa = reparto.find((c) => normalizar(c.nombre) === n || c.id === n.replace(/ /g, '_'))
  if (directa) return directa.id
  for (const c of reparto) {
    const sin = SINONIMOS_COMIDA[c.id] ?? SINONIMOS_COMIDA[normalizar(c.nombre).replace(/ /g, '_')]
    if (sin?.includes(n)) return c.id
  }
  return undefined
}

export interface ObjetivosPreparados {
  valores?: { kcal: number; proteina: number; grasa: number; carbohidratos: number; fibra?: number }
  avisos: string[]
  error?: string
  /** Reparto del archivo con tus comidas, si encaja (mismas comidas y suma 100 %). */
  reparto?: ComidaReparto[]
}

export async function prepararObjetivos(o: ObjetivosMd, base: NutricionDB = db): Promise<ObjetivosPreparados> {
  const r = completarObjetivos(o)
  if (!o.reparto.length || r.error) return r
  const actual = await leerReparto(base)
  const suma = o.reparto.reduce((s, c) => s + c.porcentaje, 0)
  if (Math.abs(suma - 100) > 0.5) return r
  const mapa = new Map<string, number>()
  for (const c of o.reparto) {
    const id = idComida(c.nombre, actual)
    if (!id || mapa.has(id)) return { ...r, avisos: [...r.avisos, `El reparto del archivo no coincide con tus comidas (${actual.map((c) => c.nombre).join(', ')}): cámbialo en Ajustes si lo quieres.`] }
    mapa.set(id, c.porcentaje)
  }
  if (mapa.size !== actual.length) return { ...r, avisos: [...r.avisos, `El reparto del archivo no incluye todas tus comidas (${actual.map((c) => c.nombre).join(', ')}): no se aplicará.`] }
  // Ajuste de redondeo para que sume exactamente 100.
  const reparto = actual.map((c) => ({ ...c, porcentaje: mapa.get(c.id)! }))
  const dif = 100 - reparto.reduce((s, c) => s + c.porcentaje, 0)
  reparto[reparto.length - 1].porcentaje += dif
  return { ...r, reparto }
}

export interface DeshacerObjetivos {
  id: string
  previo?: Objetivo
  repartoPrevio?: ComidaReparto[]
}

/** Nueva versión del objetivo vigente desde hoy (marcada «importado») y, si se pide, el reparto. */
export async function aplicarObjetivos(p: ObjetivosPreparados, conReparto: boolean, hoy: Date = new Date(), base: NutricionDB = db): Promise<DeshacerObjetivos> {
  if (!p.valores) throw new Error(p.error ?? 'Objetivo no válido')
  const id = `obj-${fechaISO(hoy)}`
  const previo = await base.objetivos.get(id)
  const repartoPrevio = conReparto && p.reparto ? await leerReparto(base) : undefined
  await guardarObjetivoManual(p.valores, hoy, base)
  await base.objetivos.update(id, { origen: 'importado' })
  if (repartoPrevio) await guardarReparto(p.reparto!, base)
  return { id, previo, repartoPrevio }
}

export async function deshacerObjetivos(d: DeshacerObjetivos, base: NutricionDB = db): Promise<void> {
  if (d.previo) await base.objetivos.put(d.previo)
  else await base.objetivos.delete(d.id)
  if (d.repartoPrevio) await guardarReparto(d.repartoPrevio, base)
}

// ── Alimentos (IMP-03) ─────────────────────────────────────────────────────

export function erroresAlimento(d: DatosEtiqueta): string[] {
  return Object.values(validarEtiqueta(d).errores)
}

export interface DeshacerAlimento {
  id: string
  /** Si tenía el mismo código de barras, cómo era antes. */
  previo?: Alimento
}

export async function importarAlimentos(lista: DatosEtiqueta[], base: NutricionDB = db): Promise<DeshacerAlimento[]> {
  const hechos: DeshacerAlimento[] = []
  for (const d of lista.filter((x) => erroresAlimento(x).length === 0)) {
    const previo = d.codigoBarras ? await base.alimentos.where('codigoBarras').equals(d.codigoBarras).first() : undefined
    const a = await crearAlimentoPropio(d, base)
    hechos.push({ id: a.id, previo })
  }
  return hechos
}

export async function deshacerAlimentos(hechos: DeshacerAlimento[], base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.alimentos, async () => {
    for (const h of hechos) {
      if (h.previo) {
        await base.alimentos.put(h.previo)
        if (h.previo.id !== h.id) await base.alimentos.update(h.id, { oculto: true, codigoBarras: undefined })
      } else await base.alimentos.update(h.id, { oculto: true })
    }
  })
  invalidarIndice()
}
