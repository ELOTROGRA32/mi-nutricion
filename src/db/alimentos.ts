/**
 * Repositorio de alimentos (entrega 1 de la fase 1).
 * - Carga BEDCA en la base local la primera vez (o cuando cambia la versión de los datos).
 * - Caché local de Open Food Facts por código de barras (RT-11).
 * - Índice de búsqueda en memoria (RT-21).
 */
import { buscar, crearIndice, normalizar, type ElementoIndice, type Resultado } from '../core/busqueda'
import type { FuenteDatos, Nutrientes } from '../core/nutricion'
import { bedcaAAlimento, type BedcaCrudo } from '../data/convertirBedca'
import { validarEtiqueta, type DatosEtiqueta } from '../core/etiqueta'
import { ahoraISO, db, type Alimento, type NutricionDB } from './db'

const CLAVE_VERSION_BEDCA = 'base.bedca.version'

/** Prioridad por fuente (RN-40): oficial > etiqueta > USDA > propios. El uso se sumará en la entrega 7. */
const PRIORIDAD_FUENTE: Record<FuenteDatos, number> = {
  bedca: 3,
  off: 2,
  usda: 1,
  propio: 0.5,
  ia_estimado: 0,
  receta: 3.5, // tus recetas, primero
}

/** Carga BEDCA en la base local si falta o está desactualizada. Devuelve cuántos alimentos cargó (0 si ya estaba). */
export async function cargarBaseAlimentos(base: NutricionDB = db): Promise<number> {
  const { default: datos } = (await import('../data/bedca.json')) as unknown as {
    default: { generado: string; alimentos: BedcaCrudo[] }
  }
  const actual = (await base.ajustes.get(CLAVE_VERSION_BEDCA))?.valor
  if (actual === datos.generado) return 0
  const t = ahoraISO()
  const alimentos: Alimento[] = datos.alimentos.map((b) => ({ ...bedcaAAlimento(b), creadoEn: t, actualizadoEn: t }))
  await base.transaction('rw', base.alimentos, base.ajustes, async () => {
    await base.alimentos.bulkPut(alimentos)
    await base.ajustes.put({ clave: CLAVE_VERSION_BEDCA, valor: datos.generado })
  })
  invalidarIndice()
  return alimentos.length
}

// ── Índice de búsqueda en memoria ──────────────────────────────────────────
let indice: ElementoIndice<Alimento>[] | null = null

export function invalidarIndice() {
  indice = null
}

async function obtenerIndice(base: NutricionDB): Promise<ElementoIndice<Alimento>[]> {
  if (!indice) {
    const todos = await base.alimentos.filter((a) => !a.oculto && !a.borradoEn).toArray()
    indice = crearIndice(
      todos,
      (a) => [a.nombre, a.marca, ...(a.sinonimos ?? [])].filter(Boolean).join(' '),
      (a) => PRIORIDAD_FUENTE[a.fuente] ?? 0,
    )
  }
  return indice
}

export async function buscarAlimentos(consulta: string, limite = 30, base: NutricionDB = db): Promise<Resultado<Alimento>[]> {
  return buscar(await obtenerIndice(base), consulta, limite)
}

// ── Open Food Facts ────────────────────────────────────────────────────────
interface ProductoOffApi {
  product_name?: string
  product_name_es?: string
  brands?: string
  nutriments?: Record<string, number | string | undefined>
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : (v as number)
  return Number.isFinite(n) ? n : undefined
}

/** Convierte un producto de Open Food Facts en Alimento (valores por 100 g, etiqueta UE → RN-06). */
export function offAAlimento(codigo: string, p: ProductoOffApi): Alimento | null {
  const n = p.nutriments ?? {}
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== undefined ? num(n['energy_100g'])! / 4.184 : undefined)
  const nombre = (p.product_name_es || p.product_name || '').trim()
  if (kcal === undefined || !nombre) return null
  const nutrientes: Nutrientes = {
    kcal,
    proteina: num(n.proteins_100g) ?? 0,
    grasa: num(n.fat_100g) ?? 0,
    carbohidratosDisponibles: num(n.carbohydrates_100g) ?? 0,
  }
  const opcionales: [keyof Nutrientes, string][] = [
    ['saturadas', 'saturated-fat_100g'],
    ['azucares', 'sugars_100g'],
    ['fibra', 'fiber_100g'],
    ['sal', 'salt_100g'],
    ['sodio', 'sodium_100g'],
  ]
  for (const [clave, campo] of opcionales) {
    const v = num(n[campo])
    if (v !== undefined) (nutrientes as unknown as Record<string, number>)[clave] = v
  }
  const t = ahoraISO()
  const marca = p.brands?.split(',')[0]?.trim() || undefined
  return {
    id: `off-${codigo}`,
    nombre,
    nombreNormalizado: normalizar(nombre),
    marca,
    fuente: 'off',
    idFuente: codigo,
    codigoBarras: codigo,
    base: '100g',
    nutrientes,
    completitud: Object.keys(nutrientes).length,
    creadoEn: t,
    actualizadoEn: t,
  }
}

export type ResultadoCodigo =
  | { estado: 'encontrado'; alimento: Alimento; origen: 'local' | 'off' }
  | { estado: 'no_encontrado' }
  | { estado: 'sin_conexion' }

/** Busca un código: primero en la base local, después en Open Food Facts (y lo guarda). */
export async function buscarPorCodigo(
  codigo: string,
  base: NutricionDB = db,
  consultarOff: (c: string) => Promise<ProductoOffApi | null> = consultarOpenFoodFacts,
): Promise<ResultadoCodigo> {
  const local = await base.alimentos.where('codigoBarras').equals(codigo).first()
  if (local && !local.borradoEn) return { estado: 'encontrado', alimento: local, origen: 'local' }
  let producto: ProductoOffApi | null
  try {
    producto = await consultarOff(codigo)
  } catch {
    return { estado: 'sin_conexion' }
  }
  const alimento = producto ? offAAlimento(codigo, producto) : null
  if (!alimento) return { estado: 'no_encontrado' }
  await base.alimentos.put(alimento)
  invalidarIndice()
  return { estado: 'encontrado', alimento, origen: 'off' }
}

async function consultarOpenFoodFacts(codigo: string): Promise<ProductoOffApi | null> {
  const campos = 'product_name,product_name_es,brands,nutriments'
  const r = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(codigo)}.json?fields=${campos}`,
  )
  if (!r.ok) return null
  const j = await r.json()
  return j.status === 1 && j.product ? (j.product as ProductoOffApi) : null
}

// ── Alimentos propios (ALI-05) ─────────────────────────────────────────────
/** Guarda un alimento creado a partir de la etiqueta. Si trae código de barras, reemplaza al que tuviera ese código. */
export async function crearAlimentoPropio(d: DatosEtiqueta, base: NutricionDB = db): Promise<Alimento> {
  const { errores, nutrientes } = validarEtiqueta(d)
  if (!nutrientes) throw new Error(`Datos no válidos: ${Object.keys(errores).join(', ')}`)
  const t = ahoraISO()
  const existente = d.codigoBarras ? await base.alimentos.where('codigoBarras').equals(d.codigoBarras).first() : undefined
  const alimento: Alimento = {
    id: existente?.fuente === 'propio' ? existente.id : `propio-${crypto.randomUUID()}`,
    nombre: d.nombre.trim(),
    nombreNormalizado: normalizar(d.nombre),
    marca: d.marca?.trim() || undefined,
    fuente: 'propio',
    codigoBarras: d.codigoBarras || undefined,
    base: d.base,
    densidadGml: d.base === '100ml' ? (d.densidadGml ?? 1) : undefined,
    nutrientes,
    completitud: Object.keys(nutrientes).length,
    creadoEn: existente?.creadoEn ?? t,
    actualizadoEn: t,
  }
  await base.transaction('rw', base.alimentos, async () => {
    // Un código de barras debe apuntar a un solo alimento: se oculta el anterior si era de otra fuente.
    if (existente && existente.id !== alimento.id) await base.alimentos.update(existente.id, { oculto: true, codigoBarras: undefined })
    await base.alimentos.put(alimento)
  })
  invalidarIndice()
  return alimento
}
