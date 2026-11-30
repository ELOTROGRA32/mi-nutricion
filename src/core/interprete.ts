/**
 * Intérprete local de texto libre (IMP-05, sin IA): «200 gramos de pollo, 70 de arroz y una cucharada de aceite».
 * Separa los elementos y reconoce cantidades, unidades y porciones orientativas. Lo que se busca
 * en la base de alimentos es el nombre que queda.
 */
import { normalizar, singular } from './busqueda'
import type { Referencia } from './referencias'

export interface ElementoTexto {
  original: string
  nombre: string
  /** Cantidad en g o ml si se ha dicho. */
  cantidad?: number
  unidad?: 'g' | 'ml'
  /** Porción («una cucharada», «2 huevos»): se resuelve con las referencias del alimento. */
  porcion?: { n: number; tipo?: string }
}

const NUMEROS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  doce: 12, quince: 15, veinte: 20, medio: 0.5, media: 0.5, cuarto: 0.25, par: 2,
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500,
}

const UNIDADES: Record<string, { u: 'g' | 'ml'; f: number }> = {
  g: { u: 'g', f: 1 }, gr: { u: 'g', f: 1 }, grs: { u: 'g', f: 1 }, gramo: { u: 'g', f: 1 }, gramos: { u: 'g', f: 1 },
  kg: { u: 'g', f: 1000 }, kilo: { u: 'g', f: 1000 }, kilos: { u: 'g', f: 1000 },
  ml: { u: 'ml', f: 1 }, mililitro: { u: 'ml', f: 1 }, mililitros: { u: 'ml', f: 1 },
  cl: { u: 'ml', f: 10 }, l: { u: 'ml', f: 1000 }, litro: { u: 'ml', f: 1000 }, litros: { u: 'ml', f: 1000 },
}

/** Porciones con nombre; su peso sale de las referencias del alimento o, si no hay, de esta tabla [DEC]. */
export const PORCIONES_GENERICAS: Record<string, number> = {
  cucharada: 10, cucharadita: 5, vaso: 250, taza: 200, rebanada: 30, loncha: 20, pieza: 150,
  puñado: 25, punado: 25, filete: 150, racion: 0, yogur: 125, lata: 330, tarrina: 60, tostada: 30, bol: 250,
}
const TIPOS_PORCION = Object.keys(PORCIONES_GENERICAS)

const NUM = String.raw`(\d+(?:[.,]\d+)?|[a-záéíóúñ]+)`

function aCantidad(t: string): number | undefined {
  const n = Number(t.replace(',', '.'))
  if (!Number.isNaN(n)) return n
  return NUMEROS[normalizar(t)]
}

/** Divide por comas, punto y coma, saltos de línea, « y », « e » y « más » (no parte «1,5»). */
export function separar(texto: string): string[] {
  return texto
    .split(/(?<!\d),|,(?!\d)|;|\n|\s+y\s+|\s+e\s+|\s+m[aá]s\s+|\s+con\s+/i)
    .map((s) => s.trim().replace(/^(y|e)\s+/i, '').replace(/[.]+$/, ''))
    .filter((s) => s.length > 0)
}

const limpiarNombre = (s: string) => s.replace(/^(de|del)\s+/i, '').replace(/\s+/g, ' ').trim()

export function interpretarElemento(original: string): ElementoTexto {
  const s = original.trim().toLowerCase().replace(/^(un par de)\s+/, '2 ')

  // «200 g de pollo», «1,5 kilos de patatas», «250ml leche»
  let m = s.match(new RegExp(String.raw`^${NUM}\s*([a-z]+)\.?\s+(?:de\s+)?(.+)$`))
  if (m) {
    const n = aCantidad(m[1])
    const u = UNIDADES[m[2]]
    if (n !== undefined && u) return { original, nombre: limpiarNombre(m[3]), cantidad: n * u.f, unidad: u.u }
  }
  m = s.match(/^(\d+(?:[.,]\d+)?)(g|gr|kg|ml|cl|l)\s+(?:de\s+)?(.+)$/)
  if (m) {
    const u = UNIDADES[m[2]]
    return { original, nombre: limpiarNombre(m[3]), cantidad: aCantidad(m[1])! * u.f, unidad: u.u }
  }
  // «una cucharada de aceite», «2 rebanadas de pan»
  m = s.match(new RegExp(String.raw`^${NUM}\s+([a-zñ]+)\s+(?:de\s+)?(.+)$`))
  if (m) {
    const n = aCantidad(m[1])
    const tipo = singular(normalizar(m[2]))
    if (n !== undefined && TIPOS_PORCION.includes(tipo)) return { original, nombre: limpiarNombre(m[3]), porcion: { n, tipo } }
  }
  // «70 de arroz» → gramos
  m = s.match(/^(\d+(?:[.,]\d+)?)\s+de\s+(.+)$/)
  if (m) return { original, nombre: limpiarNombre(m[2]), cantidad: aCantidad(m[1]), unidad: 'g' }
  // «pollo 200 g», «arroz 70g»
  m = s.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(g|gr|grs|gramos|kg|ml|cl|l|litros?)\.?$/)
  if (m) {
    const u = UNIDADES[m[3]]
    return { original, nombre: limpiarNombre(m[1]), cantidad: aCantidad(m[2])! * u.f, unidad: u.u }
  }
  // «2 huevos», «un plátano», «medio aguacate» → unidades del alimento
  m = s.match(new RegExp(String.raw`^${NUM}\s+(.+)$`))
  if (m) {
    const n = aCantidad(m[1])
    if (n !== undefined) return { original, nombre: limpiarNombre(m[2]), porcion: { n } }
  }
  return { original, nombre: limpiarNombre(s) }
}

export function interpretarTexto(texto: string): ElementoTexto[] {
  return separar(texto).map(interpretarElemento).filter((e) => e.nombre.length > 0)
}

/**
 * Gramos de una porción con las referencias del alimento: busca la referencia de ese tipo
 * («1 cucharada») o, para unidades sin tipo, la primera referencia; si no, la tabla genérica.
 * Devuelve undefined si no se puede saber (hay que pedir los gramos).
 */
export function gramosPorcion(porcion: { n: number; tipo?: string }, refs: Referencia[]): { gramos: number; etiqueta: string } | undefined {
  const { n, tipo } = porcion
  if (tipo) {
    const ref = refs.find((r) => normalizar(r.etiqueta).split(' ').map(singular).includes(tipo))
    const g = ref?.gramos ?? (tipo === 'racion' ? refs[0]?.gramos : PORCIONES_GENERICAS[tipo])
    if (!g) return undefined
    return { gramos: g * n, etiqueta: `${formatoN(n)} × ${ref ? ref.etiqueta.replace(/^1 /, '') : tipo} ≈ ${g} g` }
  }
  const ref = refs[0]
  if (!ref) return undefined
  return { gramos: ref.gramos * n, etiqueta: `${formatoN(n)} × ${ref.etiqueta.replace(/^1 /, '')} ≈ ${ref.gramos} g` }
}

const formatoN = (n: number) => String(n).replace('.', ',')
