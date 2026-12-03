/**
 * Datos para exportar el plan y para los textos de tu chat (IMP-04, fase 3 entrega 3).
 * Preferencias para el chat (alimentos que no tomas, días de partido) en `ajustes`: sin cambio de esquema
 * y entran en la copia de seguridad. Nada de esto lleva tu nombre ni tu fecha de nacimiento.
 */
import { diasPartidoHabituales, repartoMedio, type DatosResumenChat, type DiaPlanExportable } from '../core/chat'
import { ACTIVIDADES, ORDEN_ACTIVIDADES, actividadDe } from '../core/entreno'
import { registrado, resumirPeriodo, topAlimentos } from '../core/estadisticas'
import { deISO, sumarDias } from '../core/fechas'
import type { DatosInstrucciones } from '../core/importarMd'
import type { Nutrientes } from '../core/nutricion'
import { edadEn } from '../core/objetivos'
import { db, type NutricionDB } from './db'
import { kcalContadas, sesionesEnRango } from './entreno'
import { datosPeriodo } from './estadisticas'
import { objetivoPasos, pasosEntre } from './pasos'
import { leerPerfil, leerReparto, objetivoVigente } from './perfil'

// ── Preferencias para el chat ──────────────────────────────────────────────

export interface PreferenciasChat {
  /** Alimentos que no quieres en los menús. */
  excluidos: string[]
  /** Días de partido elegidos a mano (1 = lunes); sin elegir, se deducen de tus sesiones. */
  diasPartido?: number[]
}

const CLAVE = 'chat.preferencias'

export async function leerPreferenciasChat(base: NutricionDB = db): Promise<PreferenciasChat> {
  const v = (await base.ajustes.get(CLAVE))?.valor as Partial<PreferenciasChat> | undefined
  return { excluidos: v?.excluidos ?? [], ...(v?.diasPartido ? { diasPartido: v.diasPartido } : {}) }
}

export async function guardarPreferenciasChat(p: PreferenciasChat, base: NutricionDB = db): Promise<void> {
  const excluidos = [...new Set(p.excluidos.map((x) => x.trim()).filter(Boolean))]
  await base.ajustes.put({ clave: CLAVE, valor: { excluidos, ...(p.diasPartido ? { diasPartido: [...new Set(p.diasPartido)].sort() } : {}) } })
}

/** «gambas, cilantro; hígado» → ['gambas', 'cilantro', 'hígado']. */
export const leerListaExcluidos = (t: string) => t.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)

// ── Partidos ───────────────────────────────────────────────────────────────

/** Partidos de las últimas 8 semanas: los días de la semana en que sueles jugar y lo que sube tu objetivo esos días. */
export async function partidosRecientes(hoy: string, base: NutricionDB = db): Promise<{ detectados: number[]; kcalMedia?: number }> {
  const sesiones = (await sesionesEnRango(sumarDias(hoy, -56), hoy, base)).filter((s) => actividadDe(s) === 'partido')
  const kcal = sesiones.map(kcalContadas).filter((k) => k > 0)
  return { detectados: diasPartidoHabituales(sesiones.map((s) => s.fecha)), ...(kcal.length ? { kcalMedia: kcal.reduce((a, b) => a + b, 0) / kcal.length } : {}) }
}

/** Todo lo que van a llevar las instrucciones para tu chat. */
export async function datosInstrucciones(hoy: string, base: NutricionDB = db): Promise<DatosInstrucciones & { diasDetectados: number[] }> {
  const [objetivo, reparto, prefs, perfil, partidos] = await Promise.all([objetivoVigente(hoy, base), leerReparto(base), leerPreferenciasChat(base), leerPerfil(base), partidosRecientes(hoy, base)])
  const dias = prefs.diasPartido ?? partidos.detectados
  // Con «modo entreno» el objetivo sube lo que gastas en el partido; con actividad fija ya va incluido.
  const kcalExtra = perfil?.modoEntreno === 'entreno' ? partidos.kcalMedia : undefined
  return {
    ...(objetivo ? { objetivo } : {}),
    comidas: reparto,
    excluidos: prefs.excluidos,
    ...(dias.length ? { partido: { dias, ...(kcalExtra ? { kcalExtra } : {}) } } : {}),
    diasDetectados: partidos.detectados,
  }
}

// ── Exportar el plan ───────────────────────────────────────────────────────

/** Lo planificado entre dos fechas, por día y por comida (en el orden de tus comidas). */
export async function planParaExportar(desde: string, hasta: string, base: NutricionDB = db): Promise<DiaPlanExportable[]> {
  const [es, reparto] = await Promise.all([base.entradas.where('fecha').between(desde, hasta, true, true).toArray(), leerReparto(base)])
  const planificadas = es.filter((e) => !e.borradoEn && e.estado === 'planificada').sort((a, b) => a.orden - b.orden)
  const posicion = (id: string) => {
    const i = reparto.findIndex((c) => c.id === id)
    return i < 0 ? reparto.length : i
  }
  const fechas = [...new Set(planificadas.map((e) => e.fecha))].sort()
  return fechas.map((fecha) => {
    const delDia = planificadas.filter((e) => e.fecha === fecha)
    const ids = [...new Set(delDia.map((e) => e.comidaId))].sort((a, b) => posicion(a) - posicion(b))
    return {
      fecha,
      comidas: ids.map((id) => ({
        nombre: reparto.find((c) => c.id === id)?.nombre ?? id,
        lineas: delDia.filter((e) => e.comidaId === id).map((e) => ({ nombre: e.nombre, unidad: e.unidad, cantidad: e.cantidad, gramos: e.gramos, nutrientes: e.nutrientes })),
      })),
    }
  })
}

// ── Resumen para tu chat ───────────────────────────────────────────────────

/** Los 14 días cerrados antes de hoy. */
export async function datosResumenChat(hoy: string, base: NutricionDB = db): Promise<DatosResumenChat> {
  const desde = sumarDias(hoy, -14)
  const hasta = sumarDias(hoy, -1)
  const [periodo, perfil, sesiones, pasos, metaPasos, reparto, entradas] = await Promise.all([
    datosPeriodo(desde, hasta, base),
    leerPerfil(base),
    sesionesEnRango(desde, hasta, base),
    pasosEntre(desde, hasta, base),
    objetivoPasos(base),
    leerReparto(base),
    base.entradas.where('fecha').between(desde, hasta, true, true).toArray(),
  ])
  const r = resumirPeriodo(periodo.dias, hoy)
  const validos = new Set(periodo.dias.filter(registrado).map((d) => d.fecha))
  const porComida: Record<string, Nutrientes[]> = {}
  for (const e of entradas) if (!e.borradoEn && e.estado === 'comida' && validos.has(e.fecha)) (porComida[e.comidaId] ??= []).push(e.nutrientes)
  const valoresPasos = Object.values(pasos)
  return {
    desde,
    hasta,
    ...(perfil
      ? {
          perfil: {
            sexo: perfil.sexo === 'M' ? 'mujer' : 'hombre',
            edad: edadEn(deISO(perfil.fechaNacimiento), deISO(hoy)),
            alturaCm: perfil.alturaCm,
            tipo: perfil.tipo,
            ritmoPctSemana: perfil.ritmoPctSemana,
            ...(perfil.pesoObjetivoKg ? { pesoObjetivoKg: perfil.pesoObjetivoKg } : {}),
          },
        }
      : {}),
    ...(periodo.peso ? { peso: periodo.peso } : {}),
    diasCerrados: r.diasCerrados,
    diasRegistrados: r.diasRegistrados,
    diasEnRango: r.diasEnRango,
    ...(r.medias ? { medias: r.medias } : {}),
    ...(r.objetivoMedio ? { objetivoMedio: r.objetivoMedio } : {}),
    entreno: ORDEN_ACTIVIDADES.map((id) => {
      const s = sesiones.filter((x) => actividadDe(x) === id)
      return { actividad: ACTIVIDADES[id].nombre, sesiones: s.length, kcal: s.reduce((t, x) => t + kcalContadas(x), 0) }
    }),
    ...(valoresPasos.length ? { pasosMedia: valoresPasos.reduce((a, b) => a + b, 0) / valoresPasos.length, objetivoPasos: metaPasos } : {}),
    topKcal: topAlimentos(periodo.entradas, 'kcal', 5).map((t) => ({ nombre: t.nombre, pct: t.pct })),
    comidas: repartoMedio(porComida, Object.fromEntries(reparto.map((c) => [c.id, c.nombre])), r.diasRegistrados),
  }
}

/** Cambia solo lo indicado, leyendo lo guardado dentro de la misma transacción (dos cambios seguidos no se pisan). */
export async function actualizarPreferenciasChat(cambios: Partial<PreferenciasChat>, base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.ajustes, async () => {
    await guardarPreferenciasChat({ ...(await leerPreferenciasChat(base)), ...cambios }, base)
  })
}
