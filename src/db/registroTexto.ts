/** Registro rápido por texto y voz (IMP-05): empareja lo interpretado con la base de alimentos. */
import { normalizar, palabras, singular } from '../core/busqueda'
import { gramosPorcion, interpretarTexto, type ElementoTexto } from '../core/interprete'
import { referenciasPara } from '../core/referencias'
import { buscarAlimentos, cargarBaseAlimentos } from './alimentos'
import { db, type Alimento, type NutricionDB } from './db'
import { anadirEntrada, type Destino } from './diario'
import { equivalenciaDe } from './equivalencias'
import { unidadPorDefecto } from './habitual'

export interface Propuesta {
  clave: string
  original: string
  busqueda: string
  alimento?: Alimento
  alternativas: Alimento[]
  cantidad?: number
  unidad: 'g' | 'ml'
  /** Cómo se ha calculado la cantidad («1 × cucharada ≈ 10 g»). */
  nota?: string
  /** El alimento elegido ya lo habías usado antes. */
  conocido: boolean
  porcion?: ElementoTexto['porcion']
}

/**
 * Elección por defecto para palabras genéricas (BEDCA tiene muchas variantes y la búsqueda sola
 * elegiría, p. ej., «Pollo, fiambre») [DEC]. Lo que el usuario ya ha usado siempre tiene prioridad.
 */
const DEFECTOS: Record<string, string> = {
  pollo: 'Pollo, pechuga, plancha',
  'pechuga pollo': 'Pollo, pechuga, plancha',
  pechuga: 'Pollo, pechuga, plancha',
  pavo: 'Pavo, pechuga, sin piel, a la plancha',
  leche: 'Leche, semidesnatada, pasteurizada',
  pan: 'Pan blanco, de barra',
  queso: 'Queso fresco de burgos',
  nuez: 'Nuez',
  nuec: 'Nuez',
  aceite: 'Aceite de oliva',
  'aceite oliva': 'Aceite de oliva',
  lenteja: 'Lenteja, hervida',
  garbanzo: 'Garbanzo, hervido',
  atun: 'Atún, al natural',
  pasta: 'Pasta alimenticia, cruda',
  macarron: 'Pasta alimenticia, cruda',
  espagueti: 'Pasta alimenticia, cruda',
  jamon: 'Jamón serrano',
  huevo: 'Huevo de gallina fresco',
}

/**
 * Busca el alimento: primero la equivalencia que recordaste (IMP-06); si no, el que más has usado;
 * si no, el de por defecto; si no, el mejor resultado.
 */
export async function emparejarNombre(nombre: string, base: NutricionDB = db): Promise<{ alimento?: Alimento; alternativas: Alimento[]; conocido: boolean; recordado?: boolean }> {
  let alternativas = (await buscarAlimentos(nombre, 6, base)).map((r) => r.item)
  const recordado = await equivalenciaDe(nombre, base)
  if (recordado) return { alimento: recordado, alternativas: [recordado, ...alternativas.filter((x) => x.id !== recordado.id)].slice(0, 6), conocido: true, recordado: true }
  const defecto = DEFECTOS[palabras(nombre).map(singular).join(' ')]
  if (defecto) {
    const a = await base.alimentos.where('nombreNormalizado').equals(normalizar(defecto)).first()
    if (a && !a.oculto && !a.borradoEn) alternativas = [a, ...alternativas.filter((x) => x.id !== a.id)].slice(0, 6)
  }
  if (alternativas.length === 0) return { alternativas, conocido: false }
  const usos = await Promise.all(alternativas.map((a) => base.usos.where('[alimentoId+fechaHora]').between([a.id, ''], [a.id, '￿']).count()))
  let mejor = 0
  usos.forEach((n, i) => {
    if (n > usos[mejor]) mejor = i
  })
  return { alimento: alternativas[mejor], alternativas, conocido: usos[mejor] > 0 }
}

/** Cantidad para un alimento según lo dicho (gramos, ml o porción). */
export function cantidadPara(el: Pick<ElementoTexto, 'cantidad' | 'unidad' | 'porcion'>, a: Alimento | undefined): { cantidad?: number; unidad: 'g' | 'ml'; nota?: string } {
  const unidad = el.unidad ?? (a ? unidadPorDefecto(a) : 'g')
  if (el.cantidad !== undefined) return { cantidad: el.cantidad, unidad }
  if (el.porcion && a) {
    const p = gramosPorcion(el.porcion, referenciasPara(a.nombre))
    if (p) return { cantidad: p.gramos, unidad, nota: p.etiqueta.replace(/ g$/, ` ${unidad}`) }
  }
  return { unidad }
}

export async function interpretarYEmparejar(texto: string, base: NutricionDB = db): Promise<Propuesta[]> {
  await cargarBaseAlimentos(base)
  const elementos = interpretarTexto(texto)
  return Promise.all(
    elementos.map(async (el, i) => {
      const { alimento, alternativas, conocido } = await emparejarNombre(el.nombre, base)
      return { clave: `${i}-${el.nombre}`, original: el.original, busqueda: el.nombre, alimento, alternativas, conocido, porcion: el.porcion, ...cantidadPara(el, alimento) }
    }),
  )
}

export const propuestaValida = (p: Propuesta) => !!p.alimento && p.cantidad !== undefined && p.cantidad > 0 && p.cantidad <= 5000

/** Añade las propuestas válidas como grupo. Devuelve las ids nuevas (para deshacer). */
export async function anadirPropuestas(props: Propuesta[], destino: Destino, origen: 'texto' | 'voz', base: NutricionDB = db): Promise<string[]> {
  const ids: string[] = []
  for (const p of props.filter(propuestaValida)) {
    const e = await anadirEntrada({ alimento: p.alimento!, cantidad: p.cantidad!, unidad: p.unidad, comidaId: destino.comidaId, fecha: destino.fecha, origen }, base)
    ids.push(e.id)
  }
  return ids
}
