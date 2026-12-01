/**
 * Memoria de equivalencias (IMP-06): «copos de avena» → *Avena en copos* (BEDCA). Lo que eliges al importar
 * se recuerda, así que el siguiente archivo (y el registro por texto) se empareja solo.
 * Se guarda en `ajustes` (entra en la copia de seguridad; no cambia el esquema).
 */
import { normalizar } from '../core/busqueda'
import { ahoraISO, db, type Alimento, type NutricionDB } from './db'

const CLAVE = 'equivalencias'

export interface Equivalencia {
  /** Nombre tal como venía en el archivo. */
  nombre: string
  alimentoId: string
  actualizadoEn: string
}

type Mapa = Record<string, Equivalencia>

/** Clave: el nombre normalizado y sin lo que va entre paréntesis («Arroz (crudo)» = «arroz crudo»). */
export const claveEquivalencia = (nombre: string) => normalizar(nombre.replace(/[()]/g, ' '))

async function leer(base: NutricionDB): Promise<Mapa> {
  return ((await base.ajustes.get(CLAVE))?.valor as Mapa | undefined) ?? {}
}

export async function recordarEquivalencias(pares: { nombre: string; alimentoId: string }[], base: NutricionDB = db): Promise<void> {
  if (!pares.length) return
  const t = ahoraISO()
  await base.transaction('rw', base.ajustes, async () => {
    const m = await leer(base)
    for (const p of pares) {
      const k = claveEquivalencia(p.nombre)
      if (k) m[k] = { nombre: p.nombre.trim(), alimentoId: p.alimentoId, actualizadoEn: t }
    }
    await base.ajustes.put({ clave: CLAVE, valor: m })
  })
}

/** El alimento recordado para ese nombre (si sigue existiendo y no está oculto). */
export async function equivalenciaDe(nombre: string, base: NutricionDB = db): Promise<Alimento | undefined> {
  const e = (await leer(base))[claveEquivalencia(nombre)]
  if (!e) return undefined
  const a = await base.alimentos.get(e.alimentoId)
  return a && !a.oculto && !a.borradoEn ? a : undefined
}

export interface EquivalenciaConAlimento extends Equivalencia {
  clave: string
  alimento?: Alimento
}

export async function listarEquivalencias(base: NutricionDB = db): Promise<EquivalenciaConAlimento[]> {
  const m = await leer(base)
  const lista = await Promise.all(Object.entries(m).map(async ([clave, e]) => ({ ...e, clave, alimento: await base.alimentos.get(e.alimentoId) })))
  return lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export async function olvidarEquivalencia(clave: string, base: NutricionDB = db): Promise<Equivalencia | undefined> {
  let quitada: Equivalencia | undefined
  await base.transaction('rw', base.ajustes, async () => {
    const m = await leer(base)
    quitada = m[clave]
    delete m[clave]
    await base.ajustes.put({ clave: CLAVE, valor: m })
  })
  return quitada
}

export async function restaurarEquivalencia(clave: string, e: Equivalencia, base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.ajustes, async () => {
    const m = await leer(base)
    m[clave] = e
    await base.ajustes.put({ clave: CLAVE, valor: m })
  })
}
