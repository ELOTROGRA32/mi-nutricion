/**
 * Referencias orientativas de porción (D4): se muestran como atajos tocables que rellenan los gramos.
 * Son valores aproximados de uso común [DEC], no datos oficiales; lo que se guarda siempre son gramos.
 * Se asignan por palabras clave del nombre normalizado del alimento.
 */
import { normalizar } from './busqueda'

export interface Referencia {
  etiqueta: string
  gramos: number
}

const REGLAS: { claves: string[]; excluir?: string[]; refs: Referencia[] }[] = [
  { claves: ['aceite'], refs: [{ etiqueta: '1 cucharada', gramos: 10 }, { etiqueta: '1 cucharadita', gramos: 5 }] },
  { claves: ['pan'], excluir: ['panceta', 'panga', 'panecillo'], refs: [{ etiqueta: '1 rebanada', gramos: 30 }, { etiqueta: '1 barra pequeña', gramos: 80 }] },
  { claves: ['huevo'], excluir: ['flan'], refs: [{ etiqueta: '1 huevo M', gramos: 55 }, { etiqueta: '1 huevo L', gramos: 65 }] },
  { claves: ['leche', 'bebida', 'zumo', 'refresco', 'cerveza', 'vino'], excluir: ['condensada', 'polvo'], refs: [{ etiqueta: '1 vaso', gramos: 250 }, { etiqueta: '1 taza', gramos: 200 }] },
  { claves: ['yogur'], refs: [{ etiqueta: '1 yogur', gramos: 125 }] },
  { claves: ['arroz', 'pasta', 'macarron', 'espagueti', 'fideo', 'quinoa', 'cuscus'], excluir: ['leche'], refs: [{ etiqueta: '1 ración (en crudo)', gramos: 70 }] },
  { claves: ['lenteja', 'garbanzo', 'alubia', 'judia'], excluir: ['verde'], refs: [{ etiqueta: '1 ración (en crudo)', gramos: 70 }, { etiqueta: '1 ración (cocida)', gramos: 200 }] },
  { claves: ['pechuga', 'filete', 'lomo', 'solomillo'], refs: [{ etiqueta: '1 filete', gramos: 150 }] },
  { claves: ['platano'], refs: [{ etiqueta: '1 mediano (sin piel)', gramos: 120 }] },
  { claves: ['manzana', 'pera', 'naranja', 'melocoton'], refs: [{ etiqueta: '1 pieza mediana', gramos: 150 }] },
  { claves: ['queso'], refs: [{ etiqueta: '1 loncha', gramos: 20 }, { etiqueta: '1 tarrina / ración', gramos: 60 }] },
  { claves: ['azucar', 'miel'], refs: [{ etiqueta: '1 cucharadita', gramos: 5 }, { etiqueta: '1 cucharada', gramos: 15 }] },
  { claves: ['avena', 'cereales'], refs: [{ etiqueta: '1 ración', gramos: 40 }] },
  { claves: ['nuez', 'almendra', 'avellana', 'cacahuete', 'pistacho'], refs: [{ etiqueta: '1 puñado', gramos: 25 }] },
  { claves: ['jamon'], refs: [{ etiqueta: '1 loncha', gramos: 15 }] },
  { claves: ['atun', 'sardina', 'caballa', 'bonito', 'mejillon'], excluir: ['crudo', 'plancha', 'horno'], refs: [{ etiqueta: '1 lata pequeña (escurrida)', gramos: 60 }] },
  { claves: ['patata'], refs: [{ etiqueta: '1 mediana', gramos: 170 }] },
  { claves: ['tomate'], excluir: ['frito', 'triturado', 'pure', 'zumo'], refs: [{ etiqueta: '1 mediano', gramos: 120 }] },
]

export function referenciasPara(nombre: string): Referencia[] {
  const palabras = normalizar(nombre).split(' ')
  const texto = palabras.join(' ')
  const res: Referencia[] = []
  for (const r of REGLAS) {
    const coincide = r.claves.some((c) => palabras.some((p) => p === c || p.startsWith(c)))
    const excluido = r.excluir?.some((x) => texto.includes(x))
    if (coincide && !excluido) res.push(...r.refs)
  }
  return res.slice(0, 4)
}

/** ¿Se suele medir en ml? (D4: bebidas en g o ml). */
export function esLiquido(nombre: string, grupo?: string): boolean {
  const n = normalizar(nombre)
  if (grupo && normalizar(grupo).startsWith('bebidas')) return true
  return /^(leche|bebida|zumo|batido|kefir|caldo|agua|refresco|cerveza|vino)\b/.test(n) && !/(condensada|polvo|en polvo)/.test(n)
}
