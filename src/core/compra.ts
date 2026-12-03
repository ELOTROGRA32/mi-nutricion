/**
 * Lista de la compra (PLA-05, fase 3 entrega 4). Funciones puras:
 * - Sección del súper a partir del grupo BEDCA del alimento [DEC] (los alimentos sin grupo van a «Otros»).
 * - Suma de cantidades por alimento (las recetas ya llegan desglosadas en ingredientes).
 * - Marcas «comprado» / «ya lo tengo» que se conservan al cambiar el plan: si después hace falta más,
 *   el elemento vuelve a pendiente con lo que falta.
 * Sin conversión de cocido a crudo (RN-66): la tabla de factores sigue pendiente de una fuente; se compra lo que pone el plan.
 */
import { normalizar } from './busqueda'
import { numMd } from './importarMd'

export const SECCIONES = ['Frutería', 'Carnicería', 'Pescadería', 'Lácteos y huevos', 'Panadería', 'Despensa', 'Bebidas', 'Otros'] as const

const POR_GRUPO: Record<string, string> = {
  'Frutas y derivados': 'Frutería',
  'Verduras, hortalizas y derivados': 'Frutería',
  'Cárnicos y derivados': 'Carnicería',
  'Pescados, moluscos, reptiles, crustáceos y derivados': 'Pescadería',
  'Lácteos y derivados': 'Lácteos y huevos',
  'Huevos y derivados': 'Lácteos y huevos',
  'Cereales y derivados': 'Despensa',
  'Legumbres, semillas, frutos secos y derivados': 'Despensa',
  'Grasas y aceites': 'Despensa',
  'Azúcar, chocolate y derivados': 'Despensa',
  Miscelánea: 'Despensa',
  'Bebidas (no lácteas)': 'Bebidas',
}

/** Sección del súper: por el grupo del alimento; el pan, a Panadería. */
export function seccionDe(grupo: string | undefined, nombre: string): string {
  if (/^(pan|panecillo|baguette|chapata|biscote|tostada)s?\b/.test(normalizar(nombre))) return 'Panadería'
  return (grupo && POR_GRUPO[grupo]) || 'Otros'
}

/** Una sección escrita a mano («frutas y verduras») → la nuestra si se parece; si no, la de la línea. */
export function seccionEscrita(s: string): string {
  const n = normalizar(s)
  const directa = SECCIONES.find((x) => normalizar(x) === n)
  if (directa) return directa
  if (/fruta|verdura|hortaliza/.test(n)) return 'Frutería'
  if (/carne|carnic/.test(n)) return 'Carnicería'
  if (/pesca|marisco/.test(n)) return 'Pescadería'
  if (/lact|huevo|leche|yogur|queso|refrigerad/.test(n)) return 'Lácteos y huevos'
  if (/pan/.test(n)) return 'Panadería'
  if (/despensa|almacen|seco|conserva/.test(n)) return 'Despensa'
  if (/bebida/.test(n)) return 'Bebidas'
  return s.trim()
}

const ordenSeccion = (s: string) => {
  const i = (SECCIONES as readonly string[]).indexOf(s)
  return i < 0 ? SECCIONES.length - 1.5 : i // las secciones propias, antes de «Otros»
}

// ── Sumar lo del plan ──────────────────────────────────────────────────────

export interface LineaCompra {
  alimentoId?: string
  nombre: string
  grupo?: string
  unidad: 'g' | 'ml'
  cantidad: number
  /** Gramos de esa cantidad (para sumar si se mezclan g y ml). */
  gramos: number
}

export interface ElementoCompra {
  clave: string
  nombre: string
  seccion: string
  cantidad: number
  unidad: 'g' | 'ml'
  /** Cuántas veces sale en el plan. */
  veces: number
}

export const claveCompra = (l: Pick<LineaCompra, 'alimentoId' | 'nombre'>) => l.alimentoId ?? `n:${normalizar(l.nombre)}`

/** Suma por alimento: en ml si todas sus líneas son ml; si no, en gramos. */
export function sumarCompra(lineas: LineaCompra[]): ElementoCompra[] {
  const grupos = new Map<string, LineaCompra[]>()
  for (const l of lineas) {
    if (!(l.cantidad > 0)) continue
    const k = claveCompra(l)
    grupos.set(k, [...(grupos.get(k) ?? []), l])
  }
  return [...grupos].map(([clave, ls]) => {
    const ml = ls.every((l) => l.unidad === 'ml')
    return {
      clave,
      nombre: ls[0].nombre,
      seccion: seccionDe(ls.find((l) => l.grupo)?.grupo, ls[0].nombre),
      cantidad: ls.reduce((s, l) => s + (ml ? l.cantidad : l.gramos), 0),
      unidad: ml ? 'ml' : 'g',
      veces: ls.length,
    }
  })
}

// ── Marcas ─────────────────────────────────────────────────────────────────

export type EstadoCompra = 'comprado' | 'tengo'

/** Lo marcado y la cantidad que había entonces (si luego hace falta más, vuelve a pendiente). */
export interface MarcaCompra {
  estado: EstadoCompra
  cantidad?: number
}

/** Elemento añadido a mano o importado de una lista .md. */
export interface ElementoSuelto {
  id: string
  nombre: string
  seccion: string
  /** «2 paquetes», «500 g»… (texto libre). */
  cantidad?: string
  estado?: EstadoCompra
}

export interface FilaCompra {
  clave: string
  nombre: string
  seccion: string
  /** Texto de la cantidad («1,2 kg», «500 ml», «2 paquetes»). */
  cantidad?: string
  estado?: EstadoCompra
  /** Ya marcado, pero el plan pide más: lo que falta. */
  falta?: string
  suelto: boolean
  veces?: number
}

/** «1200 g» → «1,2 kg»; «250 ml» → «250 ml». Redondea a 5 g (lo pequeño, a 1 g). */
export function textoCantidad(c: number, u: 'g' | 'ml'): string {
  if (c >= 1000) return `${numMd(c / 1000, 2)} ${u === 'g' ? 'kg' : 'l'}`
  return `${numMd(c < 20 ? Math.max(1, Math.round(c)) : Math.round(c / 5) * 5)} ${u}`
}

/** Elementos del plan con sus marcas + los sueltos, ordenados por sección y nombre. */
export function filasCompra(elementos: ElementoCompra[], marcas: Record<string, MarcaCompra>, sueltos: ElementoSuelto[]): FilaCompra[] {
  const filas: FilaCompra[] = elementos.map((e) => {
    const m = marcas[e.clave]
    const base = { clave: e.clave, nombre: e.nombre, seccion: e.seccion, cantidad: textoCantidad(e.cantidad, e.unidad), suelto: false, veces: e.veces }
    if (!m) return base
    // Si el plan pide ahora más de lo que había al marcar (con margen de 5 g), falta la diferencia.
    if (m.cantidad !== undefined && e.cantidad > m.cantidad + 5) return { ...base, falta: textoCantidad(e.cantidad - m.cantidad, e.unidad) }
    return { ...base, estado: m.estado }
  })
  for (const s of sueltos) filas.push({ clave: s.id, nombre: s.nombre, seccion: s.seccion, ...(s.cantidad ? { cantidad: s.cantidad } : {}), ...(s.estado ? { estado: s.estado } : {}), suelto: true })
  return filas.sort((a, b) => ordenSeccion(a.seccion) - ordenSeccion(b.seccion) || a.seccion.localeCompare(b.seccion) || a.nombre.localeCompare(b.nombre, 'es'))
}

/** Agrupadas por sección, en orden. */
export function porSeccion(filas: FilaCompra[]): { seccion: string; filas: FilaCompra[] }[] {
  const r: { seccion: string; filas: FilaCompra[] }[] = []
  for (const f of filas) {
    const ultimo = r[r.length - 1]
    if (ultimo?.seccion === f.seccion) ultimo.filas.push(f)
    else r.push({ seccion: f.seccion, filas: [f] })
  }
  return r
}

const lineaTexto = (f: FilaCompra) => `${f.nombre}${f.falta ? `: ${f.falta} más` : f.cantidad ? `: ${f.cantidad}` : ''}`

/** Para compartir (WhatsApp, Notas…): solo lo pendiente, por secciones. */
export function textoCompartir(filas: FilaCompra[], titulo: string): string {
  const pendientes = filas.filter((f) => !f.estado)
  const out = [`🛒 ${titulo}`]
  for (const s of porSeccion(pendientes)) out.push('', `${s.seccion}:`, ...s.filas.map((f) => `☐ ${lineaTexto(f)}`))
  if (!pendientes.length) out.push('', 'Todo comprado ✓')
  return out.join('\n')
}

/** .md «tipo: lista» (se vuelve a importar): lo hecho con «- [x]». */
export function exportarListaMd(filas: FilaCompra[], nombre: string): string {
  const out = ['---', 'tipo: lista', `nombre: ${nombre}`, '---']
  for (const s of porSeccion(filas)) {
    out.push('', `## ${s.seccion}`)
    for (const f of s.filas) out.push(`- ${f.estado && !f.falta ? '[x] ' : ''}${f.nombre.replace(/:/g, ',')}${f.falta ? `: ${f.falta}` : f.cantidad ? `: ${f.cantidad}` : ''}`)
  }
  return out.join('\n') + '\n'
}
