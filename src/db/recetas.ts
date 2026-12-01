/**
 * Recetas (REC-01, REC-02). Cada receta tiene un alimento derivado (`receta-<id>`, fuente «receta») con sus
 * nutrientes por 100 g: así aparece en el buscador, en favoritos, recientes y comidas habituales sin más código.
 */
import { normalizar } from '../core/busqueda'
import { escalar } from '../core/nutricion'
import { desglosar, por100g, type Ingrediente } from '../core/recetas'
import { invalidarIndice } from './alimentos'
import { ahoraISO, db, type Alimento, type Entrada, type NutricionDB, type Receta } from './db'
import { calcularCantidad } from './diario'

export interface DatosNuevaReceta {
  nombre: string
  ingredientes: Ingrediente[]
  pesoFinalG?: number
  raciones?: number
  pasos?: string
}

/** Ingrediente a partir de un alimento de la base (copia de los nutrientes de esa cantidad). */
export function ingredienteDe(a: Alimento, cantidad: number, unidad: 'g' | 'ml' = a.base === '100ml' ? 'ml' : 'g'): Ingrediente {
  const { gramos, nutrientes } = calcularCantidad(a, cantidad, unidad)
  return { alimentoId: a.id, nombre: a.nombre, cantidad, unidad, gramos, nutrientes }
}

/** Cambia la cantidad de un ingrediente escalando su copia (no depende de que el alimento siga existiendo). */
export function cambiarCantidad(i: Ingrediente, cantidad: number): Ingrediente {
  const f = cantidad / i.cantidad
  return { ...i, cantidad, gramos: i.gramos * f, nutrientes: escalar(i.nutrientes, f * 100) }
}

export function validarReceta(d: DatosNuevaReceta): Record<string, string> {
  const e: Record<string, string> = {}
  if (!d.nombre.trim()) e.nombre = 'Ponle un nombre'
  if (d.ingredientes.length === 0) e.ingredientes = 'Añade al menos un ingrediente'
  if (d.ingredientes.some((i) => !(i.cantidad > 0))) e.ingredientes = 'Todas las cantidades deben ser mayores que 0'
  if (d.pesoFinalG !== undefined && !(d.pesoFinalG > 0 && d.pesoFinalG < 50000)) e.pesoFinalG = 'Peso no válido'
  if (d.raciones !== undefined && !(d.raciones > 0 && d.raciones <= 100)) e.raciones = 'Entre 1 y 100'
  return e
}

function alimentoDe(r: Receta): Alimento {
  const n = por100g(r)
  return {
    id: r.alimentoId,
    nombre: r.nombre,
    nombreNormalizado: r.nombreNormalizado,
    fuente: 'receta',
    base: '100g',
    nutrientes: n,
    completitud: Object.keys(n).length,
    ...(r.borradoEn ? { oculto: true } : {}),
    creadoEn: r.creadoEn,
    actualizadoEn: r.actualizadoEn,
  }
}

/** Crea (sin id) o actualiza (con id) una receta y su alimento derivado. Las entradas pasadas no cambian (RN-03). */
export async function guardarReceta(d: DatosNuevaReceta, id?: string, base: NutricionDB = db): Promise<Receta> {
  const errores = validarReceta(d)
  if (Object.keys(errores).length) throw new Error(Object.values(errores)[0])
  const t = ahoraISO()
  const previa = id ? await base.recetas.get(id) : undefined
  const rid = previa?.id ?? crypto.randomUUID()
  const r: Receta = {
    id: rid,
    nombre: d.nombre.trim(),
    nombreNormalizado: normalizar(d.nombre),
    ingredientes: d.ingredientes,
    ...(d.pesoFinalG ? { pesoFinalG: d.pesoFinalG } : {}),
    ...(d.raciones ? { raciones: d.raciones } : {}),
    ...(d.pasos?.trim() ? { pasos: d.pasos.trim() } : {}),
    alimentoId: previa?.alimentoId ?? `receta-${rid}`,
    creadoEn: previa?.creadoEn ?? t,
    actualizadoEn: t,
  }
  await base.transaction('rw', base.recetas, base.alimentos, async () => {
    await base.recetas.put(r)
    await base.alimentos.put(alimentoDe(r))
  })
  invalidarIndice()
  return r
}

export async function listarRecetas(base: NutricionDB = db): Promise<Receta[]> {
  return (await base.recetas.toArray()).filter((r) => !r.borradoEn).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export async function recetaDeAlimento(alimentoId: string, base: NutricionDB = db): Promise<Receta | undefined> {
  if (!alimentoId.startsWith('receta-')) return undefined
  const r = await base.recetas.get(alimentoId.slice('receta-'.length))
  return r && !r.borradoEn ? r : undefined
}

/** Borrado lógico: la receta desaparece del buscador; lo ya registrado se conserva. */
export async function eliminarReceta(id: string, base: NutricionDB = db): Promise<void> {
  const r = await base.recetas.get(id)
  if (!r) return
  const t = ahoraISO()
  await base.transaction('rw', base.recetas, base.alimentos, async () => {
    await base.recetas.update(id, { borradoEn: t, actualizadoEn: t })
    await base.alimentos.update(r.alimentoId, { oculto: true, actualizadoEn: t })
  })
  invalidarIndice()
}

export async function restaurarReceta(id: string, base: NutricionDB = db): Promise<void> {
  const r = await base.recetas.get(id)
  if (!r) return
  const t = ahoraISO()
  await base.transaction('rw', base.recetas, base.alimentos, async () => {
    await base.recetas.update(id, { borradoEn: undefined, actualizadoEn: t })
    await base.alimentos.update(r.alimentoId, { oculto: false, actualizadoEn: t })
  })
  invalidarIndice()
}

export async function duplicarReceta(id: string, base: NutricionDB = db): Promise<Receta> {
  const r = await base.recetas.get(id)
  if (!r) throw new Error('La receta no existe')
  return guardarReceta({ nombre: `${r.nombre} (copia)`, ingredientes: r.ingredientes, pesoFinalG: r.pesoFinalG, raciones: r.raciones, pasos: r.pasos }, undefined, base)
}

/**
 * Desglosar (REC-02): sustituye una entrada de receta por sus ingredientes escalados, en la misma comida.
 * Devuelve las ids nuevas (para deshacer: borrar las nuevas y restaurar la original).
 */
export async function desglosarEntrada(entradaId: string, base: NutricionDB = db): Promise<string[]> {
  const e = await base.entradas.get(entradaId)
  if (!e?.alimentoId) throw new Error('La entrada no es una receta')
  const r = await base.recetas.get(e.alimentoId.slice('receta-'.length))
  if (!r) throw new Error('No encuentro la receta de esta entrada')
  const partes = desglosar(r, e.gramos)
  const t = ahoraISO()
  const grupoId = crypto.randomUUID()
  const ids: string[] = []
  await base.transaction('rw', base.entradas, async () => {
    let orden = e.orden
    for (const p of partes) {
      const id = crypto.randomUUID()
      ids.push(id)
      await base.entradas.add({
        id,
        fecha: e.fecha,
        comidaId: e.comidaId,
        tipo: p.alimentoId ? 'alimento' : 'manual',
        ...(p.alimentoId ? { alimentoId: p.alimentoId } : {}),
        nombre: p.nombre,
        cantidad: p.cantidad,
        unidad: p.unidad,
        gramos: p.gramos,
        nutrientes: p.nutrientes,
        estado: 'comida',
        grupoId,
        origen: 'desglose',
        orden: orden++,
        creadoEn: t,
        actualizadoEn: t,
      } satisfies Entrada)
    }
    await base.entradas.update(entradaId, { borradoEn: t, actualizadoEn: t })
  })
  return ids
}

export async function deshacerDesglose(entradaId: string, nuevas: string[], base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.entradas, async () => {
    await base.entradas.bulkDelete(nuevas)
    await base.entradas.update(entradaId, { borradoEn: undefined, actualizadoEn: ahoraISO() })
  })
}
