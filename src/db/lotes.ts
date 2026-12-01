/** Cocinado en lote (REC-03): cocinar una tanda, registrar porciones y ver lo que queda. */
import { estadoLote, por100gLote, type EstadoLote } from '../core/lotes'
import { escalar } from '../core/nutricion'
import { pesoRacion } from '../core/recetas'
import { ahoraISO, db, type Entrada, type Lote, type NutricionDB } from './db'
import type { Destino } from './diario'

export interface LoteConEstado extends Lote {
  registradoG: number
  restanteG: number
  estado: EstadoLote
  /** Peso de una ración de esta tanda (si la receta tiene raciones). */
  racionG?: number
}

export async function cocinarLote(recetaId: string, pesoTotalG: number, fecha: string, base: NutricionDB = db): Promise<Lote> {
  const r = await base.recetas.get(recetaId)
  if (!r || r.borradoEn) throw new Error('La receta no existe')
  if (!(pesoTotalG > 0 && pesoTotalG < 50000)) throw new RangeError('Peso del lote no válido')
  const t = ahoraISO()
  const lote: Lote = {
    id: crypto.randomUUID(),
    recetaId,
    nombre: r.nombre,
    fecha,
    pesoTotalG,
    nutrientes100: por100gLote(r, pesoTotalG),
    ...(r.raciones ? { raciones: r.raciones } : {}),
    creadoEn: t,
    actualizadoEn: t,
  }
  await base.lotes.add(lote)
  return lote
}

async function gramosPorLote(desde: string, base: NutricionDB): Promise<Record<string, number>> {
  const res: Record<string, number> = {}
  for (const e of await base.entradas.where('fecha').aboveOrEqual(desde).toArray()) {
    if (e.loteId && !e.borradoEn && e.estado === 'comida') res[e.loteId] = (res[e.loteId] ?? 0) + e.gramos
  }
  return res
}

function conEstado(l: Lote, registrado: number, hoy: string): LoteConEstado {
  const racion = l.raciones ? pesoRacion({ ingredientes: [], pesoFinalG: l.pesoTotalG, raciones: l.raciones }) : undefined
  return { ...l, registradoG: registrado, restanteG: Math.max(0, l.pesoTotalG - registrado), estado: estadoLote(l, registrado, hoy), racionG: racion }
}

/** Lotes de los últimos 30 días con lo que queda y su estado, del más reciente al más antiguo. */
export async function listarLotes(hoy: string, base: NutricionDB = db): Promise<LoteConEstado[]> {
  const lotes = (await base.lotes.toArray()).filter((l) => !l.borradoEn)
  if (!lotes.length) return []
  const desde = lotes.reduce((m, l) => (l.fecha < m ? l.fecha : m), lotes[0].fecha)
  const g = await gramosPorLote(desde, base)
  return lotes.map((l) => conEstado(l, g[l.id] ?? 0, hoy)).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creadoEn.localeCompare(a.creadoEn))
}

export async function lotesActivos(hoy: string, base: NutricionDB = db): Promise<LoteConEstado[]> {
  return (await listarLotes(hoy, base)).filter((l) => l.estado === 'activo')
}

/** Registra una porción del lote en el diario (copia de nutrientes). No deja pasar de lo que queda. */
export async function registrarDeLote(loteId: string, gramos: number, destino: Destino, hoy: string, base: NutricionDB = db): Promise<Entrada> {
  const l = (await listarLotes(hoy, base)).find((x) => x.id === loteId)
  if (!l) throw new Error('El lote no existe')
  if (!(gramos > 0)) throw new RangeError('Cantidad no válida')
  if (gramos > l.restanteG + 0.5) throw new RangeError(`Solo quedan ${Math.round(l.restanteG)} g en el lote`)
  const t = ahoraISO()
  const e: Entrada = {
    id: crypto.randomUUID(),
    fecha: destino.fecha,
    comidaId: destino.comidaId,
    tipo: 'alimento',
    loteId,
    nombre: l.nombre,
    cantidad: gramos,
    unidad: 'g',
    gramos,
    nutrientes: escalar(l.nutrientes100, gramos),
    estado: 'comida',
    origen: 'lote',
    orden: await base.entradas.where({ fecha: destino.fecha, comidaId: destino.comidaId }).count(),
    creadoEn: t,
    actualizadoEn: t,
  }
  await base.entradas.add(e)
  return e
}

/** «Terminar lote» (se acabó o se tiró): deja de aparecer como activo. */
export async function terminarLote(id: string, base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  await base.lotes.update(id, { terminadoEn: t, actualizadoEn: t })
}

export async function reabrirLote(id: string, base: NutricionDB = db): Promise<void> {
  await base.lotes.update(id, { terminadoEn: undefined, actualizadoEn: ahoraISO() })
}
