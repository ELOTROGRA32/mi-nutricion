/**
 * Copia de seguridad (CONF-03): exportar e importar todos los datos en un archivo JSON.
 * Importar FUSIONA y nunca borra: añade lo que falta y, si un registro existe en los dos lados,
 * se queda con el más reciente (actualizadoEn). Los ajustes de la copia solo rellenan los que faltan,
 * salvo al restaurar en un móvil sin datos.
 */
import { db, VERSION_ESQUEMA, type NutricionDB } from './db'

export const CLAVE_ULTIMA_COPIA = 'copia.ultima'
const CLAVES_EXCLUIDAS = new Set(['base.bedca.version', 'portapapeles.dia'])
const TABLAS_ID = ['entradas', 'pesos', 'favoritos', 'objetivos', 'habituales', 'pasos', 'entrenos', 'recetas', 'lotes', 'checkins', 'fases'] as const

export interface CopiaDatos {
  app: 'mi-nutricion'
  esquema: number
  exportadoEn: string
  tablas: {
    alimentos: unknown[]
    entradas: unknown[]
    dias: unknown[]
    pesos: unknown[]
    usos: unknown[]
    favoritos: unknown[]
    objetivos: unknown[]
    habituales: unknown[]
    /** Desde el esquema 4; las copias antiguas no lo tienen. */
    pasos?: unknown[]
    /** Desde el esquema 5 (entrenamientos). */
    entrenos?: unknown[]
    /** Desde el esquema 6 (recetas). */
    recetas?: unknown[]
    /** Desde el esquema 7 (lotes cocinados). */
    lotes?: unknown[]
    /** Desde el esquema 8 (revisiones semanales y fases). */
    checkins?: unknown[]
    fases?: unknown[]
    ajustes: unknown[]
  }
}

export type ResumenCopia = Record<'entradas' | 'pesos' | 'alimentos' | 'favoritos' | 'habituales' | 'objetivos' | 'pasos' | 'entrenos' | 'recetas' | 'lotes' | 'checkins' | 'fases', number> & { dias: number }

export async function exportarDatos(base: NutricionDB = db): Promise<CopiaDatos> {
  return {
    app: 'mi-nutricion',
    esquema: VERSION_ESQUEMA,
    exportadoEn: new Date().toISOString(),
    tablas: {
      // La base BEDCA se carga sola en cada móvil: solo se guardan los alimentos propios y de Open Food Facts.
      alimentos: await base.alimentos.filter((a) => a.fuente !== 'bedca').toArray(),
      entradas: await base.entradas.toArray(),
      dias: await base.dias.toArray(),
      pesos: await base.pesos.toArray(),
      usos: (await base.usos.toArray()).map(({ id: _id, ...u }) => u),
      favoritos: await base.favoritos.toArray(),
      objetivos: await base.objetivos.toArray(),
      habituales: await base.habituales.toArray(),
      pasos: await base.pasos.toArray(),
      entrenos: await base.entrenos.toArray(),
      recetas: await base.recetas.toArray(),
      lotes: await base.lotes.toArray(),
      checkins: await base.checkins.toArray(),
      fases: await base.fases.toArray(),
      ajustes: (await base.ajustes.toArray()).filter((k) => !CLAVES_EXCLUIDAS.has(k.clave)),
    },
  }
}

export function nombreArchivoCopia(fecha = new Date()): string {
  const iso = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
  return `mi-nutricion-copia-${iso}.json`
}

/** Comprueba que el archivo es una copia de esta app. Devuelve la copia o un mensaje de error. */
export function leerCopia(texto: string): { copia?: CopiaDatos; error?: string } {
  let d: unknown
  try {
    d = JSON.parse(texto)
  } catch {
    return { error: 'El archivo no es un JSON válido.' }
  }
  const c = d as Partial<CopiaDatos>
  if (c?.app !== 'mi-nutricion' || typeof c.tablas !== 'object' || !c.tablas) return { error: 'Este archivo no es una copia de Mi Nutrición.' }
  if (typeof c.esquema !== 'number' || c.esquema > VERSION_ESQUEMA) return { error: 'La copia es de una versión más nueva de la app. Actualiza la app y vuelve a intentarlo.' }
  for (const t of ['alimentos', 'entradas', 'dias', 'pesos', 'usos', 'favoritos', 'objetivos', 'habituales', 'pasos', 'entrenos', 'recetas', 'lotes', 'checkins', 'fases', 'ajustes'] as const) {
    const v = (c.tablas as Record<string, unknown>)[t]
    if (v !== undefined && !Array.isArray(v)) return { error: `La copia está dañada (${t}).` }
  }
  return { copia: c as CopiaDatos }
}

export function resumirCopia(c: CopiaDatos): ResumenCopia {
  const t = c.tablas
  const entradas = (t.entradas ?? []) as { fecha: string; borradoEn?: string }[]
  const vivas = entradas.filter((e) => !e.borradoEn)
  return {
    entradas: vivas.length,
    dias: new Set(vivas.map((e) => e.fecha)).size,
    pesos: ((t.pesos ?? []) as { borradoEn?: string }[]).filter((p) => !p.borradoEn).length,
    alimentos: (t.alimentos ?? []).length,
    favoritos: ((t.favoritos ?? []) as { borradoEn?: string }[]).filter((f) => !f.borradoEn).length,
    habituales: ((t.habituales ?? []) as { borradoEn?: string }[]).filter((h) => !h.borradoEn).length,
    objetivos: (t.objetivos ?? []).length,
    pasos: ((t.pasos ?? []) as { borradoEn?: string }[]).filter((p) => !p.borradoEn).length,
    entrenos: ((t.entrenos ?? []) as { borradoEn?: string }[]).filter((p) => !p.borradoEn).length,
    recetas: ((t.recetas ?? []) as { borradoEn?: string }[]).filter((p) => !p.borradoEn).length,
    lotes: ((t.lotes ?? []) as { borradoEn?: string }[]).filter((p) => !p.borradoEn).length,
    checkins: (t.checkins ?? []).length,
    fases: (t.fases ?? []).length,
  }
}

type ConFecha = { id: string; actualizadoEn?: string }

/** Fusiona la copia con los datos del móvil. Nunca borra nada. Devuelve cuántos registros se añadieron o actualizaron. */
export async function importarDatos(c: CopiaDatos, base: NutricionDB = db): Promise<number> {
  let cambios = 0
  const t = c.tablas
  const sinPerfil = !(await base.ajustes.get('perfil'))
  await base.transaction('rw', [base.alimentos, base.entradas, base.dias, base.pesos, base.usos, base.favoritos, base.objetivos, base.habituales, base.pasos, base.entrenos, base.recetas, base.lotes, base.checkins, base.fases, base.ajustes], async () => {
    const fusionar = async (tabla: (typeof TABLAS_ID)[number] | 'alimentos', filas: unknown[]) => {
      const tb = base.table(tabla)
      for (const f of filas as ConFecha[]) {
        if (!f || typeof f.id !== 'string') continue
        const local = (await tb.get(f.id)) as ConFecha | undefined
        if (!local || (f.actualizadoEn ?? '') > (local.actualizadoEn ?? '')) {
          await tb.put(f)
          cambios++
        }
      }
    }
    await fusionar('alimentos', t.alimentos ?? [])
    for (const nombre of TABLAS_ID) await fusionar(nombre, t[nombre] ?? [])

    for (const d of (t.dias ?? []) as { fecha: string }[]) {
      if (d?.fecha && !(await base.dias.get(d.fecha))) {
        await base.dias.put(d as never)
        cambios++
      }
    }
    // Usos (cantidad habitual): sin id propio; se evita duplicar por alimento + momento.
    const existentes = new Set((await base.usos.toArray()).map((u) => `${u.alimentoId}|${u.fechaHora}`))
    for (const u of (t.usos ?? []) as { alimentoId: string; comidaId: string; fechaHora: string; gramos: number }[]) {
      if (!u?.alimentoId || existentes.has(`${u.alimentoId}|${u.fechaHora}`)) continue
      await base.usos.add({ alimentoId: u.alimentoId, comidaId: u.comidaId, fechaHora: u.fechaHora, gramos: u.gramos })
      cambios++
    }
    // Ajustes (perfil, reparto, reasignación…): en un móvil sin perfil se restauran todos; si no, solo los que faltan.
    for (const k of (t.ajustes ?? []) as { clave: string; valor: unknown }[]) {
      if (!k?.clave || CLAVES_EXCLUIDAS.has(k.clave)) continue
      if (sinPerfil || !(await base.ajustes.get(k.clave))) {
        await base.ajustes.put(k)
        cambios++
      }
    }
  })
  return cambios
}

export async function marcarCopiaHecha(base: NutricionDB = db): Promise<void> {
  await base.ajustes.put({ clave: CLAVE_ULTIMA_COPIA, valor: new Date().toISOString() })
}

export async function ultimaCopia(base: NutricionDB = db): Promise<string | undefined> {
  return (await base.ajustes.get(CLAVE_ULTIMA_COPIA))?.valor as string | undefined
}

/** Borra TODOS los datos personales (la base BEDCA se conserva). Solo tras confirmación explícita. */
export async function borrarTodosLosDatos(base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', [base.alimentos, base.entradas, base.dias, base.pesos, base.usos, base.favoritos, base.objetivos, base.habituales, base.pasos, base.entrenos, base.recetas, base.lotes, base.checkins, base.fases, base.ajustes], async () => {
    await Promise.all([base.entradas.clear(), base.dias.clear(), base.pesos.clear(), base.usos.clear(), base.favoritos.clear(), base.objetivos.clear(), base.habituales.clear(), base.pasos.clear(), base.entrenos.clear(), base.recetas.clear(), base.lotes.clear(), base.checkins.clear(), base.fases.clear()])
    await base.alimentos.filter((a) => a.fuente !== 'bedca').delete()
    const claves = (await base.ajustes.toArray()).map((k) => k.clave).filter((k) => k !== 'base.bedca.version')
    await base.ajustes.bulkDelete(claves)
  })
}
