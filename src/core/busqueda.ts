/**
 * Motor de búsqueda local de alimentos (ALI-02, RN-40, RT-21).
 * - Sin distinguir mayúsculas ni tildes.
 * - Tolerante a errores: 1 error por cada 5 letras (mínimo 4 letras para admitir error).
 * - Sinónimos regionales.
 * - Todas las palabras de la búsqueda deben coincidir (Y lógico).
 */

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Palabras vacías que no aportan a la búsqueda. */
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'en', 'y', 'a', 'al', 'sin', 'para', 'un', 'una'])

export function palabras(texto: string): string[] {
  return normalizar(texto)
    .split(' ')
    .filter((p) => p.length > 0 && !VACIAS.has(p))
}

/** Sinónimos (normalizados). Cada grupo se considera equivalente. */
const GRUPOS_SINONIMOS: string[][] = [
  ['patata', 'papa', 'patatas', 'papas'],
  ['platano', 'banana', 'banano'],
  ['melocoton', 'durazno'],
  ['zumo', 'jugo'],
  ['judia', 'judias', 'alubia', 'alubias', 'frijol', 'frijoles', 'habichuela'],
  ['vaina', 'vainas'],
  ['maiz', 'choclo', 'millo'],
  ['nata', 'crema'],
  ['gamba', 'gambas', 'camaron', 'camarones', 'langostino'],
  ['calabacin', 'zucchini'],
  ['batata', 'boniato', 'camote'],
  ['guisante', 'guisantes', 'arveja', 'arvejas', 'chicharo'],
  ['aguacate', 'palta'],
  ['pavo', 'chompipe'],
  ['cerdo', 'porcino', 'chancho'],
  ['ternera', 'vacuno', 'res', 'buey'],
  ['yogur', 'yogurt', 'yoghurt'],
  ['huevo', 'huevos'],
  ['refresco', 'gaseosa'],
  ['bebida', 'leche'], // bebidas vegetales: BEDCA las llama «leche de almendra», «leche de soja»…
  ['hervido', 'hervida', 'cocido', 'cocida'],
  ['plancha', 'parrilla'],
  ['frito', 'frita'],
  ['asado', 'asada', 'horno'],
  ['crudo', 'cruda'],
  ['entero', 'entera'],
  ['desnatado', 'desnatada', 'light'],
  ['semidesnatado', 'semidesnatada'],
]

/** Singular aproximado: 'lentejas' → 'lenteja', 'limones' → 'limon'. */
export function singular(p: string): string {
  if (p.length > 4 && p.endsWith('es') && !/[aeiou]es$/.test(p)) return p.slice(0, -2)
  if (p.length > 3 && p.endsWith('s')) return p.slice(0, -1)
  return p
}
const SINONIMOS = new Map<string, string[]>()
for (const g of GRUPOS_SINONIMOS) for (const p of g) SINONIMOS.set(p, g.filter((x) => x !== p))

/** Distancia de Damerau-Levenshtein con límite (devuelve límite + 1 si se supera). */
export function distancia(a: string, b: string, limite: number): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1
  const m = a.length
  const n = b.length
  let previa2: number[] = []
  let previa = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const actual = [i]
    let minFila = i
    for (let j = 1; j <= n; j++) {
      const coste = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(previa[j] + 1, actual[j - 1] + 1, previa[j - 1] + coste)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, previa2[j - 2] + 1)
      actual[j] = v
      if (v < minFila) minFila = v
    }
    if (minFila > limite) return limite + 1
    previa2 = previa
    previa = actual
  }
  return previa[n]
}

/** 1 error por cada 5 letras; palabras de menos de 4 letras deben coincidir exactamente (o como prefijo). */
export function erroresPermitidos(palabra: string): number {
  return palabra.length < 4 ? 0 : Math.max(1, Math.floor(palabra.length / 5))
}

/** Puntuación de una palabra de la búsqueda frente a las palabras de un alimento (0 = no coincide). */
function puntuarPalabra(q: string, objetivo: string[]): number {
  let mejor = 0
  const sq = singular(q)
  const candidatas = [...new Set([q, sq, ...(SINONIMOS.get(q) ?? []), ...(SINONIMOS.get(sq) ?? [])])]
  for (const c of candidatas) {
    const esSinonimo = c !== q && c !== sq
    for (const p of objetivo) {
      let s = 0
      if (p === c) s = 10
      else if (p.startsWith(c)) s = 7
      else if (c.length >= 3 && p.includes(c)) s = 4
      else {
        const lim = erroresPermitidos(c)
        if (lim > 0) {
          const pref = p.slice(0, c.length + lim)
          const d = Math.min(distancia(c, p, lim), distancia(c, pref, lim))
          if (d <= lim) s = 5 - d
        }
      }
      if (esSinonimo) s *= 0.9
      if (s > mejor) mejor = s
    }
  }
  return mejor
}

export interface ElementoIndice<T> {
  item: T
  palabras: string[]
  normalizado: string
  /** Bonificación por fuente o uso (RN-40). */
  prioridad: number
}

export function crearIndice<T>(
  items: T[],
  nombre: (t: T) => string,
  prioridad: (t: T) => number = () => 0,
): ElementoIndice<T>[] {
  return items.map((item) => {
    const n = normalizar(nombre(item))
    return { item, normalizado: n, palabras: palabras(n).map(singular), prioridad: prioridad(item) }
  })
}

export interface Resultado<T> {
  item: T
  puntuacion: number
}

/** Busca en el índice. Devuelve los mejores resultados ordenados. */
export function buscar<T>(indice: ElementoIndice<T>[], consulta: string, limite = 30): Resultado<T>[] {
  const q = palabras(consulta)
  if (q.length === 0) return []
  const qNorm = normalizar(consulta)
  const res: Resultado<T>[] = []
  for (const e of indice) {
    let total = 0
    let ok = true
    for (const p of q) {
      const s = puntuarPalabra(p, e.palabras)
      if (s === 0) {
        ok = false
        break
      }
      total += s
    }
    if (!ok) continue
    // Bonificaciones: empieza igual que la búsqueda, primera palabra coincidente, nombres cortos, prioridad.
    if (e.normalizado.startsWith(qNorm)) total += 6
    if (e.palabras[0] && puntuarPalabra(q[0], [e.palabras[0]]) >= 7) total += 4
    total += Math.max(0, 3 - e.palabras.length * 0.4)
    total += e.prioridad
    res.push({ item: e.item, puntuacion: total })
  }
  res.sort((a, b) => b.puntuacion - a.puntuacion)
  return res.slice(0, limite)
}
