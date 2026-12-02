/** Exportar a CSV (CONF-03): diario, peso y entrenos. Solo lee: no cambia nada de la base. */
import { aCsv, type Celda } from '../core/csv'
import { nombreSesion } from '../core/entreno'
import { carbohidratosNetos, carbohidratosTotales } from '../core/nutricion'
import { db, type NutricionDB } from './db'
import { kcalContadas } from './entreno'
import { leerReparto } from './perfil'

export type TipoCsv = 'diario' | 'peso' | 'entrenos'

export async function csvDiario(base: NutricionDB = db): Promise<{ texto: string; filas: number }> {
  const reparto = await leerReparto(base)
  const nombre = new Map(reparto.map((c, i) => [c.id, { nombre: c.nombre, orden: i }]))
  const es = (await base.entradas.toArray())
    .filter((e) => !e.borradoEn && e.estado === 'comida')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (nombre.get(a.comidaId)?.orden ?? 99) - (nombre.get(b.comidaId)?.orden ?? 99) || a.orden - b.orden)
  const filas: Celda[][] = [['fecha', 'comida', 'alimento', 'cantidad', 'unidad', 'kcal', 'proteina_g', 'carbohidratos_g', 'carbohidratos_netos_g', 'fibra_g', 'grasa_g']]
  for (const e of es) {
    const n = e.nutrientes
    filas.push([e.fecha, nombre.get(e.comidaId)?.nombre ?? e.comidaId, e.nombre, e.cantidad, e.unidad, n.kcal, n.proteina, carbohidratosTotales(n), carbohidratosNetos(n), n.fibra ?? 0, n.grasa])
  }
  return { texto: aCsv(filas), filas: es.length }
}

export async function csvPeso(base: NutricionDB = db): Promise<{ texto: string; filas: number }> {
  const ps = (await base.pesos.toArray()).filter((p) => !p.borradoEn).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const filas: Celda[][] = [['fecha', 'peso_kg', 'grasa_pct', 'nota'], ...ps.map((p) => [p.fecha, p.kg, p.grasaPct, p.nota])]
  return { texto: aCsv(filas), filas: ps.length }
}

export async function csvEntrenos(base: NutricionDB = db): Promise<{ texto: string; filas: number }> {
  const ss = (await base.entrenos.toArray()).filter((s) => !s.borradoEn).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const filas: Celda[][] = [
    ['fecha', 'actividad', 'minutos', 'distancia_km', 'kcal_contadas', 'kcal_a_mano', 'notas'],
    ...ss.map((s) => [s.fecha, nombreSesion(s), s.minutos, s.distanciaKm, kcalContadas(s), s.kcalManual !== undefined ? 'sí' : 'no', s.notas]),
  ]
  return { texto: aCsv(filas), filas: ss.length }
}

export function generarCsv(tipo: TipoCsv, base: NutricionDB = db) {
  return tipo === 'diario' ? csvDiario(base) : tipo === 'peso' ? csvPeso(base) : csvEntrenos(base)
}
