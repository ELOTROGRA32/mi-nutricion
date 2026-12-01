/** Fases de objetivo (SEG-07): fase actual, historial, nueva fase con resumen de la anterior (y deshacer). */
import { objetivoConEntreno } from '../core/entreno'
import { resumenFase, type ResumenFase } from '../core/fases'
import { sumarDias } from '../core/fechas'
import type { TipoObjetivo } from '../core/objetivos'
import { calcularObjetivo, type Perfil } from '../core/plan'
import { validarDias } from '../core/recalibracion'
import { ahoraISO, db, type Fase, type NutricionDB, type Objetivo } from './db'
import { kcalContadas, sesionesEnRango } from './entreno'
import { guardarPerfil, historialObjetivos, leerPerfil } from './perfil'
import { listarPesos } from './peso'
import { diasVentana } from './revision'

export interface FaseActual extends Fase {
  /** Aún no guardada: la que empezó con tu primer objetivo. */
  virtual?: boolean
}

/** La fase abierta o, si nunca has creado una, la que empezó con tu primer objetivo. */
export async function faseActual(hoy: string, base: NutricionDB = db): Promise<FaseActual | undefined> {
  const abierta = (await base.fases.toArray()).filter((f) => !f.borradoEn && !f.fin).sort((a, b) => b.inicio.localeCompare(a.inicio))[0]
  if (abierta) return abierta
  const perfil = await leerPerfil(base)
  if (!perfil) return undefined
  const objetivos = await historialObjetivos(base)
  const ultimaCerrada = (await listarFases(base))[0]
  const inicio = ultimaCerrada?.fin ? sumarDias(ultimaCerrada.fin, 1) : (objetivos[objetivos.length - 1]?.vigenteDesde ?? hoy)
  const t = ahoraISO()
  return { id: 'fase-virtual', tipo: perfil.tipo, ritmoPctSemana: perfil.ritmoPctSemana, inicio, pesoInicio: perfil.pesoKg, ...(perfil.pesoObjetivoKg ? { pesoObjetivo: perfil.pesoObjetivoKg } : {}), virtual: true, creadoEn: t, actualizadoEn: t }
}

/** Fases cerradas, de la más reciente a la más antigua. */
export async function listarFases(base: NutricionDB = db): Promise<Fase[]> {
  return (await base.fases.toArray()).filter((f) => !f.borradoEn && f.fin).sort((a, b) => b.inicio.localeCompare(a.inicio))
}

/** Resumen de un periodo con el diario, los pesajes, los objetivos y los entrenos. */
export async function calcularResumen(inicio: string, fin: string, base: NutricionDB = db): Promise<ResumenFase> {
  const perfil = await leerPerfil(base)
  const modo = perfil?.modoEntreno ?? 'fijo'
  const [dias, pesos, objetivos, sesiones, entradas] = await Promise.all([
    diasVentana(inicio, fin, base),
    listarPesos(base),
    historialObjetivos(base),
    sesionesEnRango(inicio, fin, base),
    base.entradas.where('fecha').between(inicio, fin, true, true).toArray(),
  ])
  const bmr = perfil ? calcularObjetivo(perfil, new Date(fin + 'T12:00:00')).bmr : 0
  const validados = validarDias(dias, bmr).map((v, i) => ({ ...dias[i], ...v }))
  const extra = new Map(dias.map((d) => [d.fecha, d.kcalEntreno]))
  const objetivoDe = (fecha: string) => {
    const o = objetivos.find((x) => x.vigenteDesde <= fecha)
    return o ? objetivoConEntreno(o, extra.get(fecha) ?? 0, modo) : undefined
  }
  return resumenFase({
    inicio,
    fin,
    dias: validados,
    pesajes: pesos.map((p) => ({ fecha: p.fecha, kg: p.kg })),
    objetivoDe,
    entradas: entradas.filter((e) => !e.borradoEn && e.estado === 'comida').map((e) => ({ nombre: e.nombre, kcal: e.nutrientes.kcal })),
    entrenos: sesiones.map((s) => ({ kcal: kcalContadas(s) })),
    restarEntreno: modo === 'entreno' ? dias.reduce((s, d) => s + d.kcalEntreno, 0) / Math.max(1, dias.length) : 0,
  })
}

export interface NuevaFase {
  tipo: TipoObjetivo
  ritmoPctSemana: number
  pesoObjetivo?: number
}

/** El perfil con la nueva fase (y el último peso registrado, para que el cálculo use tu peso actual). */
export async function perfilParaFase(n: NuevaFase, base: NutricionDB = db): Promise<Perfil | undefined> {
  const perfil = await leerPerfil(base)
  if (!perfil) return undefined
  const ultimo = (await listarPesos(base)).sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
  const p: Perfil = { ...perfil, tipo: n.tipo, ritmoPctSemana: n.tipo === 'mantener' ? 0 : n.ritmoPctSemana, pesoKg: ultimo?.kg ?? perfil.pesoKg }
  if (n.pesoObjetivo && n.tipo !== 'mantener') p.pesoObjetivoKg = n.pesoObjetivo
  else delete p.pesoObjetivoKg
  return p
}

export interface DeshacerFase {
  perfilPrevio: Perfil
  objetivoId: string
  objetivoPrevio?: Objetivo
  nuevaId: string
  cerrada: { id: string; virtual: boolean; previa?: Fase }
}

/** Cierra la fase actual con su resumen (hasta ayer) y empieza otra hoy con su objetivo calculado. */
export async function empezarFase(n: NuevaFase, hoy: string, base: NutricionDB = db): Promise<DeshacerFase> {
  const perfilPrevio = await leerPerfil(base)
  const actual = await faseActual(hoy, base)
  const perfil = await perfilParaFase(n, base)
  if (!perfilPrevio || !actual || !perfil) throw new Error('Completa tu perfil primero')
  const fin = actual.inicio < hoy ? sumarDias(hoy, -1) : hoy
  const resumen = await calcularResumen(actual.inicio, fin, base)
  const t = ahoraISO()
  const cerrada: Fase = { ...actual, id: actual.virtual ? crypto.randomUUID() : actual.id, fin, resumen, actualizadoEn: t }
  delete (cerrada as FaseActual).virtual
  const nueva: Fase = {
    id: crypto.randomUUID(),
    tipo: perfil.tipo,
    ritmoPctSemana: perfil.ritmoPctSemana,
    inicio: hoy,
    pesoInicio: perfil.pesoKg,
    ...(perfil.pesoObjetivoKg ? { pesoObjetivo: perfil.pesoObjetivoKg } : {}),
    creadoEn: t,
    actualizadoEn: t,
  }
  const objetivoId = `obj-${hoy}`
  const objetivoPrevio = await base.objetivos.get(objetivoId)
  const previa = actual.virtual ? undefined : await base.fases.get(actual.id)
  await base.fases.put(cerrada)
  await base.fases.put(nueva)
  await guardarPerfil(perfil, new Date(hoy + 'T12:00:00'), base)
  return { perfilPrevio, objetivoId, objetivoPrevio, nuevaId: nueva.id, cerrada: { id: cerrada.id, virtual: !!actual.virtual, previa } }
}

export async function deshacerFase(u: DeshacerFase, base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.fases, base.objetivos, base.ajustes, async () => {
    await base.fases.delete(u.nuevaId)
    if (u.cerrada.virtual) await base.fases.delete(u.cerrada.id)
    else if (u.cerrada.previa) await base.fases.put(u.cerrada.previa)
    await base.ajustes.put({ clave: 'perfil', valor: u.perfilPrevio })
    if (u.objetivoPrevio) await base.objetivos.put(u.objetivoPrevio)
    else await base.objetivos.delete(u.objetivoId)
  })
}
