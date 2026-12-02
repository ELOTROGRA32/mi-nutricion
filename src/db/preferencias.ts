/**
 * Preferencias de la app (CONF-02): tema y nutrientes visibles en Hoy. Se guardan en `ajustes`
 * (sin cambio de esquema). El tema se copia además en localStorage para aplicarlo al arrancar sin parpadeo.
 */
import { db, type NutricionDB } from './db'

export type Tema = 'oscuro' | 'claro' | 'auto'

export interface Preferencias {
  tema: Tema
  /** Barra de fibra en el resumen de Hoy. */
  verFibra: boolean
  /** Carbohidratos netos (informativo, NUT-02) en Hoy. */
  verNetos: boolean
}

export const PREFERENCIAS_DEFECTO: Preferencias = { tema: 'oscuro', verFibra: false, verNetos: false }
const CLAVE = 'preferencias'
const CLAVE_LOCAL = 'nutricion.tema'

export async function leerPreferencias(base: NutricionDB = db): Promise<Preferencias> {
  const v = (await base.ajustes.get(CLAVE))?.valor as Partial<Preferencias> | undefined
  return { ...PREFERENCIAS_DEFECTO, ...(v ?? {}) }
}

export async function guardarPreferencias(cambios: Partial<Preferencias>, base: NutricionDB = db): Promise<Preferencias> {
  const p = { ...(await leerPreferencias(base)), ...cambios }
  await base.ajustes.put({ clave: CLAVE, valor: p })
  if (cambios.tema) {
    try {
      localStorage.setItem(CLAVE_LOCAL, cambios.tema)
    } catch {
      /* sin localStorage */
    }
    aplicarTema(cambios.tema)
  }
  return p
}

/** Tema efectivo: «auto» sigue al sistema. */
export function temaEfectivo(t: Tema): 'oscuro' | 'claro' {
  if (t !== 'auto') return t
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'oscuro'
}

let temaActual: Tema = 'oscuro'

/** Pone data-tema en <html> y el color de la barra del sistema. */
export function aplicarTema(t: Tema): void {
  temaActual = t
  if (typeof document === 'undefined') return
  const e = temaEfectivo(t)
  document.documentElement.dataset.tema = e
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', e === 'claro' ? '#f2f2f5' : '#121212')
}

/** Al arrancar: el tema guardado en localStorage y, si es «auto», escucha los cambios del sistema. */
export function iniciarTema(): void {
  let t: Tema = 'oscuro'
  try {
    const v = localStorage.getItem(CLAVE_LOCAL)
    if (v === 'claro' || v === 'auto' || v === 'oscuro') t = v
  } catch {
    /* sin localStorage */
  }
  aplicarTema(t)
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => temaActual === 'auto' && aplicarTema('auto'))
}
