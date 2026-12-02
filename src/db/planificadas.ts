/**
 * Comidas planificadas (fase 3, entrega 1; PLA-01 parte «mostrar y marcar»).
 * Son entradas del diario con estado «planificada»: no suman ni cuentan como uso hasta marcarlas
 * como comidas (✓). Todo se puede deshacer y nada toca lo que ya está registrado como comido.
 */
import { macrosEntrada } from '../core/dia'
import { ahoraISO, db, type Entrada, type NutricionDB } from './db'
import { eliminarEntradas, entradasDelDia, type Destino } from './diario'

const ordenadas = (es: Entrada[]) => [...es].sort((a, b) => a.orden - b.orden)

/** Ids de lo planificado en un día (o en una comida de ese día), en su orden. */
export async function idsPlanificadas(fecha: string, comidaId?: string, base: NutricionDB = db): Promise<string[]> {
  return ordenadas((await entradasDelDia(fecha, base)).filter((e) => e.estado === 'planificada' && (!comidaId || e.comidaId === comidaId))).map((e) => e.id)
}

export interface Marcado {
  ids: string[]
  usos: number[]
}

/** ✓ Comido: pasa lo planificado a comidas (ahora sí suma) y registra el uso (cantidad habitual). */
export async function marcarComidas(ids: string[], base: NutricionDB = db): Promise<Marcado> {
  const t = ahoraISO()
  const r: Marcado = { ids: [], usos: [] }
  await base.transaction('rw', base.entradas, base.usos, async () => {
    for (const e of await base.entradas.bulkGet(ids)) {
      if (!e || e.borradoEn || e.estado !== 'planificada') continue
      await base.entradas.update(e.id, { estado: 'comida', actualizadoEn: t })
      r.ids.push(e.id)
      if (e.alimentoId) r.usos.push((await base.usos.add({ alimentoId: e.alimentoId, comidaId: e.comidaId, fechaHora: t, gramos: e.gramos })) as number)
    }
  })
  return r
}

/** Deshace un ✓: vuelve a planificada y quita los usos que se registraron. */
export async function desmarcarComidas(m: Marcado, base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.entradas, base.usos, async () => {
    for (const id of m.ids) await base.entradas.update(id, { estado: 'planificada' })
    await base.usos.bulkDelete(m.usos)
  })
}

/** Copia entradas (comidas o planificadas) al plan de otro día o comida. Devuelve las ids nuevas. */
export async function copiarAlPlan(ids: string[], destino: Destino | ((e: Entrada) => Destino), base: NutricionDB = db): Promise<string[]> {
  const t = ahoraISO()
  const nuevas: string[] = []
  await base.transaction('rw', base.entradas, async () => {
    const lista = ordenadas((await base.entradas.bulkGet(ids)).filter((e): e is Entrada => !!e && !e.borradoEn))
    for (const e of lista) {
      const d = typeof destino === 'function' ? destino(e) : destino
      const id = crypto.randomUUID()
      const orden = await base.entradas.where({ fecha: d.fecha, comidaId: d.comidaId }).count()
      await base.entradas.add({ ...e, id, fecha: d.fecha, comidaId: d.comidaId, estado: 'planificada', origen: 'plan', orden, creadoEn: t, actualizadoEn: t, borradoEn: undefined, loteId: undefined })
      nuevas.push(id)
    }
  })
  return nuevas
}

/** Copia el plan de un día a otro: añadir o sustituir el plan que hubiera (lo comido no se toca). */
export async function copiarPlan(origen: string, destino: string, modo: 'anadir' | 'sustituir', base: NutricionDB = db): Promise<{ nuevas: string[]; borradas: string[] }> {
  const borradas = modo === 'sustituir' ? await idsPlanificadas(destino, undefined, base) : []
  if (borradas.length) await eliminarEntradas(borradas, base)
  const nuevas = await copiarAlPlan(await idsPlanificadas(origen, undefined, base), (e) => ({ fecha: destino, comidaId: e.comidaId }), base)
  return { nuevas, borradas }
}

/** Vacía el plan de un día (borrado lógico: se deshace con restaurarEntradas). */
export async function vaciarPlan(fecha: string, comidaId?: string, base: NutricionDB = db): Promise<string[]> {
  const ids = await idsPlanificadas(fecha, comidaId, base)
  await eliminarEntradas(ids, base)
  return ids
}

/** kcal y número de elementos planificados por día en [desde, hasta]. */
export async function planPorDia(desde: string, hasta: string, base: NutricionDB = db): Promise<Record<string, { kcal: number; n: number }>> {
  const lista = await base.entradas.where('fecha').between(desde, hasta, true, true).toArray()
  const r: Record<string, { kcal: number; n: number }> = {}
  for (const e of lista) {
    if (e.borradoEn || e.estado !== 'planificada') continue
    const x = (r[e.fecha] ??= { kcal: 0, n: 0 })
    x.kcal += macrosEntrada(e.nutrientes).kcal
    x.n++
  }
  return r
}
