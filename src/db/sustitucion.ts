/**
 * Sustituir un alimento (PLA-04, P-17; fase 3 entrega 5).
 * Lo planificado se cambia (con deshacer); lo ya comido no se toca nunca: solo se proponen sustitutos
 * para la próxima vez, que se pueden planificar.
 */
import { alternativasPara, type ResultadoSustitucion } from '../core/sustitucion'
import { leerPreferenciasChat } from './chat'
import { ahoraISO, db, type Alimento, type Entrada, type NutricionDB } from './db'
import { calcularCantidad } from './diario'

export interface SustitucionesDeEntrada extends ResultadoSustitucion {
  excluidos: string[]
}

const VACIO: SustitucionesDeEntrada = { criterio: 'kcal', objetivo: 0, alternativas: [], excluidos: [] }

/** Candidatos: BEDCA y lo tuyo siempre; lo escaneado o importado, solo si ya lo has tomado. */
function utilizable(a: Alimento, usos: Map<string, number>): boolean {
  if (a.oculto || a.borradoEn) return false
  return a.fuente === 'bedca' || a.fuente === 'propio' || a.fuente === 'receta' || usos.has(a.id)
}

export async function sustitucionesDeEntrada(id: string, base: NutricionDB = db): Promise<SustitucionesDeEntrada> {
  const e = await base.entradas.get(id)
  const original = e?.alimentoId ? await base.alimentos.get(e.alimentoId) : undefined
  if (!e || !original || e.tipo === 'manual') return VACIO
  const usos = new Map<string, number>()
  for (const u of await base.usos.toArray()) usos.set(u.alimentoId, (usos.get(u.alimentoId) ?? 0) + 1)
  const receta = original.fuente === 'receta'
  const todos = receta ? await base.alimentos.where('fuente').equals('receta').toArray() : await base.alimentos.toArray()
  const candidatos = todos.filter((a) => utilizable(a, usos) && (receta || a.fuente !== 'receta'))
  const { excluidos } = await leerPreferenciasChat(base)
  // Una receta, por otra receta igualando kcal (RN-65: «mismo tipo de plato»).
  const r = alternativasPara(original, e, candidatos, { excluidos, usos, ...(receta ? { criterio: 'kcal' as const } : {}) })
  return { ...r, excluidos }
}

/**
 * Cambia lo planificado por otro alimento (misma comida, mismo día, mismo orden).
 * Devuelve la entrada anterior para deshacer. Lo ya comido no se cambia.
 */
export async function sustituirEntrada(id: string, alimentoId: string, cantidad: number, base: NutricionDB = db): Promise<Entrada> {
  return base.transaction('rw', base.entradas, base.alimentos, async () => {
    const e = await base.entradas.get(id)
    const a = await base.alimentos.get(alimentoId)
    if (!e || e.borradoEn) throw new Error('Ese alimento ya no está en el plan')
    if (e.estado !== 'planificada') throw new Error('Lo ya comido no se cambia')
    if (!a) throw new Error('Ese alimento ya no existe')
    const unidad = a.base === '100ml' ? 'ml' : 'g'
    const { gramos, nutrientes } = calcularCantidad(a, cantidad, unidad)
    await base.entradas.put({ ...e, tipo: 'alimento', alimentoId, nombre: a.nombre, cantidad, unidad, gramos, nutrientes, actualizadoEn: ahoraISO() })
    return e
  })
}

/** Deshacer un cambio: vuelve a dejar la entrada como estaba. */
export async function deshacerSustitucion(previa: Entrada, base: NutricionDB = db): Promise<void> {
  await base.entradas.put(previa)
}
