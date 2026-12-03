/**
 * Exportar y resúmenes para tu chat (IMP-04, fase 3 entrega 3). Funciones puras:
 * - exportarPlanMd: el plan de uno o varios días en el formato que la app importa (ida y vuelta).
 * - diasPartidoHabituales: los días de la semana en que sueles jugar, a partir de tus sesiones.
 * - resumenChat: tus medias de 14 días para pegar en un chat, sin nombre ni fecha de nacimiento.
 */
import { macrosEntrada } from './dia'
import { deISO } from './fechas'
import { diaSemanaDe, numMd, textoValores } from './importarMd'
import { sumar, type Nutrientes } from './nutricion'

// ── Exportar un plan ───────────────────────────────────────────────────────

export interface LineaPlanExportable {
  nombre: string
  unidad: 'g' | 'ml'
  cantidad: number
  gramos: number
  nutrientes: Nutrientes
}

export interface DiaPlanExportable {
  fecha: string
  comidas: { nombre: string; lineas: LineaPlanExportable[] }[]
}

const DIAS_TITULO = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

/** «2026-12-07» → «Lunes 07/12/2026» (el lector saca de ahí el día y la fecha). */
export function tituloFecha(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${DIAS_TITULO[diaSemanaDe(iso) - 1]} ${d}/${m}/${a}`
}

/** «Pan: integral» rompería la línea «- Nombre: 40 g». */
const nombreLinea = (n: string) => n.replace(/:/g, ',').replace(/\s+/g, ' ').trim()

/** Cantidad tal cual si es g o ml; cualquier otra cosa se pasa a gramos (lo que se guardó). */
const cantidadLinea = (l: LineaPlanExportable) => (l.unidad === 'ml' ? `${numMd(l.cantidad, 1)} ml` : `${numMd(l.unidad === 'g' ? l.cantidad : l.gramos, 1)} g`)

/** Plan en .md: «tipo: plan», un «#» por día con su fecha y totales, un «##» por comida y una línea por alimento. */
export function exportarPlanMd(p: { nombre?: string; dias: DiaPlanExportable[] }): string {
  const dias = p.dias.filter((d) => d.comidas.some((c) => c.lineas.length))
  const out = ['---', 'tipo: plan']
  if (p.nombre) out.push(`nombre: ${p.nombre}`)
  if (dias.length) out.push(`inicio: ${dias[0].fecha}`)
  out.push('---')
  for (const d of dias) {
    const comidas = d.comidas.filter((c) => c.lineas.length)
    const totalDia = sumar(comidas.flatMap((c) => c.lineas.map((l) => l.nutrientes)))
    out.push('', `# ${tituloFecha(d.fecha)} · ${textoValores(totalDia)}`)
    for (const c of comidas) {
      out.push('', `## ${c.nombre} · ${textoValores(sumar(c.lineas.map((l) => l.nutrientes)))}`)
      for (const l of c.lineas) out.push(`- ${nombreLinea(l.nombre)}: ${cantidadLinea(l)} · ${textoValores(l.nutrientes)}`)
    }
  }
  return out.join('\n') + '\n'
}

// ── Días de partido ────────────────────────────────────────────────────────

/** Días de la semana (1 = lunes) con al menos 2 partidos en las fechas dadas (las de las últimas semanas). */
export function diasPartidoHabituales(fechas: string[], minimo = 2): number[] {
  const n = new Map<number, number>()
  for (const f of new Set(fechas)) n.set(diaSemanaDe(f), (n.get(diaSemanaDe(f)) ?? 0) + 1)
  return [...n].filter(([, v]) => v >= minimo).map(([d]) => d).sort((a, b) => a - b)
}

// ── Resumen para tu chat ───────────────────────────────────────────────────

export interface Macros4 {
  kcal: number
  proteina: number
  carbohidratos: number
  grasa: number
  fibra?: number
}

export interface DatosResumenChat {
  desde: string
  hasta: string
  perfil?: { sexo: 'hombre' | 'mujer'; edad: number; alturaCm: number; tipo: 'perder' | 'mantener' | 'ganar'; ritmoPctSemana: number; pesoObjetivoKg?: number }
  peso?: { inicio: number; fin: number; cambioTendencia?: number }
  diasCerrados: number
  diasRegistrados: number
  diasEnRango: number
  medias?: Macros4
  objetivoMedio?: Macros4
  entreno: { actividad: string; sesiones: number; kcal: number }[]
  pasosMedia?: number
  objetivoPasos?: number
  topKcal: { nombre: string; pct: number }[]
  comidas?: { nombre: string; kcal: number; pct: number }[]
}

const fechaCorta = (iso: string) => {
  const d = deISO(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

const macrosTexto = (m: Macros4) =>
  `${numMd(m.kcal)} kcal · P ${numMd(m.proteina)} g · C ${numMd(m.carbohidratos)} g · G ${numMd(m.grasa)} g${m.fibra !== undefined ? ` · fibra ${numMd(m.fibra)} g` : ''}`

const OBJETIVO_TEXTO = { perder: 'perder grasa', mantener: 'mantener el peso', ganar: 'ganar peso' }

/** Texto para pegar en un chat de IA. Sin nombre ni fecha de nacimiento (solo la edad). */
export function resumenChat(d: DatosResumenChat): string {
  const out = [`Resumen de mis últimos ${d.diasCerrados} días (del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}), sacado de mi app de nutrición:`]
  if (d.perfil) {
    const p = d.perfil
    const ritmo = p.tipo === 'mantener' ? '' : ` a un ${numMd(p.ritmoPctSemana, 2)} % del peso por semana`
    out.push(`- Yo: ${p.sexo}, ${p.edad} años, ${numMd(p.alturaCm)} cm. Objetivo: ${OBJETIVO_TEXTO[p.tipo]}${ritmo}${p.pesoObjetivoKg ? ` (hasta ${numMd(p.pesoObjetivoKg, 1)} kg)` : ''}.`)
  }
  if (d.peso) {
    const t = d.peso.cambioTendencia
    out.push(`- Peso: ${numMd(d.peso.inicio, 1)} → ${numMd(d.peso.fin, 1)} kg${t !== undefined ? ` (tendencia ${t > 0 ? '+' : ''}${numMd(t, 1)} kg)` : ''}.`)
  }
  out.push(`- Días registrados: ${d.diasRegistrados} de ${d.diasCerrados}${d.diasRegistrados ? ` (${d.diasEnRango} dentro de ±10 % de mis kcal)` : ''}.`)
  if (d.medias) out.push(`- Media diaria comida: ${macrosTexto(d.medias)}.`)
  if (d.objetivoMedio) out.push(`- Objetivo medio esos días: ${macrosTexto(d.objetivoMedio)}.`)
  if (d.comidas?.length) out.push(`- Reparto medio: ${d.comidas.map((c) => `${c.nombre} ${numMd(c.kcal)} kcal (${numMd(c.pct)} %)`).join(', ')}.`)
  const entreno = d.entreno.filter((e) => e.sesiones > 0)
  if (entreno.length) out.push(`- Entreno: ${entreno.map((e) => `${e.actividad} ×${e.sesiones} (${numMd(e.kcal)} kcal)`).join(', ')}.`)
  else out.push('- Entreno: ninguna sesión apuntada.')
  if (d.pasosMedia !== undefined) out.push(`- Pasos: media de ${numMd(d.pasosMedia)} al día${d.objetivoPasos ? ` (objetivo ${numMd(d.objetivoPasos)})` : ''}.`)
  if (d.topKcal.length) out.push(`- Lo que más kcal me aporta: ${d.topKcal.map((t) => `${t.nombre.toLowerCase()} (${numMd(t.pct)} %)`).join(', ')}.`)
  out.push('', 'Lo que te pido:')
  return out.join('\n')
}

/** Medias por comida de los días registrados (para el reparto). */
export function repartoMedio(porComida: Record<string, Nutrientes[]>, nombres: Record<string, string>, dias: number): { nombre: string; kcal: number; pct: number }[] {
  if (!dias) return []
  const kcal = Object.entries(porComida).map(([id, ns]) => ({ nombre: nombres[id] ?? id, kcal: ns.reduce((s, n) => s + macrosEntrada(n).kcal, 0) / dias }))
  const total = kcal.reduce((s, c) => s + c.kcal, 0)
  return total ? kcal.map((c) => ({ ...c, pct: (100 * c.kcal) / total })) : []
}
