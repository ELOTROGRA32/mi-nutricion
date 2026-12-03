/**
 * Lector de archivos .md (IMP-01 planes, IMP-02 recetas, IMP-03 objetivos y alimentos) y exportación de recetas (IMP-04).
 * Formato en 02_ESPECIFICACION/09_importacion_md.md. Tolera los errores típicos de los chats:
 * negritas, emojis, «aprox.», «gr/grs/gramos», tablas Markdown en vez de listas y falta de cabecera.
 * Las líneas que no entiende no se pierden: se devuelven en `noEntendidas`.
 */
import { normalizar } from './busqueda'
import type { DatosEtiqueta } from './etiqueta'
import { interpretarElemento, type ElementoTexto } from './interprete'
import { escalar, formatoNumero, type Nutrientes } from './nutricion'
import { macrosEntrada } from './dia'
import { pesoBase, pesoRacion, por100g, totales, type DatosReceta, type Ingrediente } from './recetas'
import { deISO, sumarDias } from './fechas'

export type TipoMd = 'receta' | 'objetivos' | 'alimentos' | 'plan' | 'lista'

/** Valores nutricionales escritos en el archivo (C = carbohidratos totales, D13). */
export interface ValoresMd {
  kcal?: number
  proteina?: number
  carbohidratos?: number
  grasa?: number
}

export interface LineaAlimentoMd {
  original: string
  nombre: string
  cantidad?: number
  unidad?: 'g' | 'ml'
  /** «1 ración» de una receta, «2 huevos»… (se resuelve con las referencias del alimento). */
  porcion?: ElementoTexto['porcion']
  nota?: string
  valores?: ValoresMd
}

export interface RecetaMd {
  nombre: string
  raciones?: number
  pesoFinalG?: number
  ingredientes: LineaAlimentoMd[]
  pasos?: string
}

export interface ObjetivosMd {
  kcal?: number
  proteina?: number
  grasa?: number
  carbohidratos?: number
  fibra?: number
  reparto: { nombre: string; porcentaje: number }[]
}

export interface ComidaPlanMd {
  nombre: string
  valores?: ValoresMd
  alimentos: LineaAlimentoMd[]
}

export interface DiaPlanMd {
  titulo: string
  /** Fecha escrita en el título (# 2026-12-01). */
  fecha?: string
  /** 1 = lunes … 7 = domingo, si el título es un día de la semana. */
  diaSemana?: number
  valores?: ValoresMd
  comidas: ComidaPlanMd[]
}

export interface PlanMd {
  inicio?: string
  dias: DiaPlanMd[]
}

export type DocumentoMd =
  | { tipo: 'plan'; plan: PlanMd }
  | { tipo: 'receta'; recetas: RecetaMd[] }
  | { tipo: 'objetivos'; objetivos: ObjetivosMd }
  | { tipo: 'alimentos'; alimentos: DatosEtiqueta[] }
  | { tipo: 'lista'; lista: ElementoListaMd[] }

/** Un elemento de una lista de la compra: «- [x] Plátanos: 1200 g» bajo «## Frutería». */
export interface ElementoListaMd {
  nombre: string
  seccion?: string
  cantidad?: number
  unidad?: 'g' | 'ml'
  /** Cantidad escrita que no son g ni ml («2 paquetes»). */
  nota?: string
  hecho: boolean
}

export interface LecturaMd {
  doc?: DocumentoMd
  nombre?: string
  noEntendidas: string[]
  error?: string
}

// ── Utilidades de línea ─────────────────────────────────────────────────────

const NUMERO = String.raw`(\d+(?:[.,]\d+)?)`
const UNIDAD = String.raw`(g|gr|grs|gramos?|kg|kilos?|ml|mililitros?|cl|l|litros?)`
const FACTOR: Record<string, { u: 'g' | 'ml'; f: number }> = {
  g: { u: 'g', f: 1 }, gr: { u: 'g', f: 1 }, grs: { u: 'g', f: 1 }, gramo: { u: 'g', f: 1 }, gramos: { u: 'g', f: 1 },
  kg: { u: 'g', f: 1000 }, kilo: { u: 'g', f: 1000 }, kilos: { u: 'g', f: 1000 },
  ml: { u: 'ml', f: 1 }, mililitro: { u: 'ml', f: 1 }, mililitros: { u: 'ml', f: 1 },
  cl: { u: 'ml', f: 10 }, l: { u: 'ml', f: 1000 }, litro: { u: 'ml', f: 1000 }, litros: { u: 'ml', f: 1000 },
}

/** «1,5» → 1.5; «2.300» (miles) → 2300. */
export const aNum = (s: string) => (/^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, '')): Number(s.replace(',', '.')))

/** Número para el .md: sin separador de miles y con coma decimal (se vuelve a leer igual). */
export const numMd = (v: number, dec = 0) => String(Math.round(v * 10 ** dec) / 10 ** dec).replace('.', ',')

/** Quita negritas, cursivas, código, emojis y «aprox.»; deja los espacios simples. */
export function limpiarLinea(s: string): string {
  return s
    .replace(/\*\*|__|`/g, '')
    .replace(/(^|\s)\*(\S)/g, '$1$2')
    .replace(/(\S)\*(\s|$)/g, '$1$2')
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu, '')
    .replace(/\b(aprox\.?|aproximadamente|unos|unas)\s*/gi, '')
    .replace(/[~≈]\s*/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+:/g, ':')
    .trim()
}

/** Quita la viñeta («- », «* », «• », «1. », «- [x] ») y dice si lo era. */
function sinVineta(s: string): { texto: string; vineta: boolean } {
  const m = s.match(/^(?:[-*•+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/)
  return m ? { texto: m[1].trim(), vineta: true } : { texto: s, vineta: false }
}

/** Fila de tabla Markdown → «celda1: celda2 · celda3…» (o null si es separador o cabecera). */
function filaTabla(s: string): string | null | undefined {
  if (!/^\|.*\|$/.test(s)) return undefined
  const celdas = s.slice(1, -1).split('|').map((c) => c.trim())
  if (celdas.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) return null
  const n = normalizar(celdas.join(' '))
  if (/^(ingrediente|alimento|nutriente|campo|comida|concepto)s?\b/.test(n) && !/\d/.test(n)) return null
  const [a, b, ...resto] = celdas.filter((c) => c !== '')
  if (b === undefined) return a ?? null
  return [`${a}: ${b}`, ...resto].join(' · ')
}

/** «450 kcal · P 17 g · C 71 g · G 8 g» o «proteínas 17 g, carbohidratos 71 g, grasas 8 g». */
export function leerValores(s: string): ValoresMd | undefined {
  const v: ValoresMd = {}
  const kcal = s.match(new RegExp(String.raw`${NUMERO}\s*kcal`, 'i'))
  if (kcal) v.kcal = aNum(kcal[1])
  const letra = (l: string, largo: string) =>
    s.match(new RegExp(String.raw`(?:^|[\s·,;(])${l}\s*:?\s*${NUMERO}\s*g?\b`)) ??
    s.match(new RegExp(String.raw`(?:${largo})\s*:?\s*${NUMERO}\s*g?\b`, 'i'))
  const p = letra('P', String.raw`prote[ií]nas?`)
  const c = letra('(?:C|HC)', String.raw`carbohidratos|hidratos(?: de carbono)?|carbs?`)
  const g = letra('G', String.raw`grasas?|l[ií]pidos`)
  if (p) v.proteina = aNum(p[1])
  if (c) v.carbohidratos = aNum(c[1])
  if (g) v.grasa = aNum(g[1])
  return Object.keys(v).length ? v : undefined
}

/** Separa «nombre: cantidad» de los valores nutricionales («· 225 kcal · P 8 g…»). */
function partirValores(s: string): { base: string; valores?: ValoresMd } {
  const i = s.search(/\s[·|]\s/)
  if (i < 0) return { base: s }
  const resto = s.slice(i)
  return { base: s.slice(0, i).trim(), valores: leerValores(resto) }
}

/** Una línea de alimento: «Nombre: 120 g (nota)», «120 g de nombre», «Receta: X: 1 ración», «2 huevos». */
export function leerLineaAlimento(linea: string): LineaAlimentoMd | undefined {
  const original = linea
  const { base, valores } = partirValores(linea)
  let s = base.replace(/^receta\s*:\s*/i, '')
  let nota: string | undefined
  const notaFinal = s.match(/^(.*\d\s*[a-zA-Z.]*)\s*\(([^()]*)\)$/)
  if (notaFinal) {
    s = notaFinal[1].trim()
    nota = notaFinal[2].trim()
  }
  const conValores = (l: LineaAlimentoMd): LineaAlimentoMd => ({ ...l, ...(nota ? { nota } : {}), ...(valores ? { valores } : {}) })

  // «Nombre: 120 g», «Nombre - 120 g», «Nombre 120 g»
  let m = s.match(new RegExp(String.raw`^(.+?)\s*(?:[:–—-]\s*|\s)${NUMERO}\s*${UNIDAD}\.?$`, 'i'))
  if (m) {
    const u = FACTOR[m[3].toLowerCase()]
    return conValores({ original, nombre: m[1].trim(), cantidad: aNum(m[2]) * u.f, unidad: u.u })
  }
  // «Nombre: 1 ración», «Nombre: 2 raciones»
  m = s.match(new RegExp(String.raw`^(.+?)\s*:\s*${NUMERO}\s*raci[oó]n(?:es)?$`, 'i'))
  if (m) return conValores({ original, nombre: m[1].trim(), porcion: { n: aNum(m[2]), tipo: 'racion' } })
  // «120 g de nombre»
  m = s.match(new RegExp(String.raw`^${NUMERO}\s*${UNIDAD}\.?\s+(?:de\s+)?(.+)$`, 'i'))
  if (m) {
    const u = FACTOR[m[2].toLowerCase()]
    return conValores({ original, nombre: m[3].trim(), cantidad: aNum(m[1]) * u.f, unidad: u.u })
  }
  // «Nombre: 2 unidades», «2 huevos», «una cucharada de aceite» → intérprete de texto
  const dosPuntos = s.match(/^(.+?)\s*:\s*(.+)$/)
  const el = interpretarElemento(dosPuntos ? `${dosPuntos[2].replace(/\s*(unidad|unidades|ud|uds)\.?$/i, '')} ${dosPuntos[1]}` : s)
  if (el.porcion || el.cantidad !== undefined) {
    const nombre = dosPuntos ? dosPuntos[1].trim() : el.nombre
    return conValores({ original, nombre, cantidad: el.cantidad, unidad: el.unidad, porcion: el.porcion })
  }
  return undefined
}

// ── Cabecera y tipo ─────────────────────────────────────────────────────────

const claveNorm = (k: string) => normalizar(k).replace(/ /g, '_')

/** Cabecera entre «---» (claves normalizadas: «peso_final», «tipo»…) y resto del texto. */
export function leerCabecera(texto: string): { meta: Record<string, string>; lineas: string[] } {
  const todas = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')
  // Algunos chats envuelven la respuesta en ```markdown … ```
  const lineas = todas.filter((l) => !/^\s*```/.test(l))
  const meta: Record<string, string> = {}
  let i = 0
  while (i < lineas.length && !lineas[i].trim()) i++
  if (lineas[i]?.trim() === '---') {
    let j = i + 1
    while (j < lineas.length && lineas[j].trim() !== '---') {
      const m = limpiarLinea(lineas[j]).match(/^([^:]+):\s*(.*)$/)
      if (m) meta[claveNorm(m[1])] = m[2].trim()
      j++
    }
    if (j < lineas.length) return { meta, lineas: lineas.slice(j + 1) }
  }
  return { meta, lineas }
}

const TIPOS: Record<string, TipoMd> = {
  receta: 'receta', recetas: 'receta', objetivo: 'objetivos', objetivos: 'objetivos', dieta: 'objetivos',
  alimento: 'alimentos', alimentos: 'alimentos', plan: 'plan', menu: 'plan', lista: 'lista', compra: 'lista',
}

function adivinarTipo(lineas: string[]): TipoMd | undefined {
  const n = lineas.map((l) => normalizar(l))
  if (n.some((l) => /^(ingredientes|ingredients)$/.test(l))) return 'receta'
  if (n.some((l) => /^(proteinas?|kcal|calorias)\b/.test(l)) && n.some((l) => /^reparto$/.test(l) || /^(grasas?|carbohidratos|hidratos)\b/.test(l))) {
    return lineas.some((l) => /^#\s/.test(l.trim())) ? 'alimentos' : 'objetivos'
  }
  return undefined
}

// ── Recetas ────────────────────────────────────────────────────────────────

type Seccion = 'ingredientes' | 'pasos' | 'ignorar' | 'ninguna'

function seccionDe(titulo: string): Seccion {
  const n = normalizar(titulo)
  if (/^(ingredientes|ingredients)/.test(n)) return 'ingredientes'
  if (/^(pasos|preparacion|elaboracion|instrucciones|modo de preparacion)/.test(n)) return 'pasos'
  return 'ignorar' // «Nutrientes», «Notas», «Valores»…: no son ingredientes ni pasos
}

function leerPesoMeta(v?: string): number | undefined {
  if (!v) return undefined
  const m = limpiarLinea(v).match(new RegExp(String.raw`^${NUMERO}\s*(kg|g|gr|gramos)?`, 'i'))
  if (!m) return undefined
  return aNum(m[1]) * (m[2]?.toLowerCase() === 'kg' ? 1000 : 1)
}

function leerRecetas(meta: Record<string, string>, lineas: string[], noEntendidas: string[]): RecetaMd[] {
  const recetas: RecetaMd[] = []
  let actual: RecetaMd | undefined
  let seccion: Seccion = 'ninguna'
  const pasos = new Map<RecetaMd, string[]>()
  const nueva = (nombre: string) => {
    actual = { nombre, ingredientes: [] }
    recetas.push(actual)
    pasos.set(actual, [])
    seccion = 'ninguna'
  }
  const hayVarias = lineas.some((l) => /^#\s/.test(l.trim()))
  if (!hayVarias) {
    nueva(meta.nombre ?? 'Receta importada')
    actual!.raciones = meta.raciones ? aNum(meta.raciones) : undefined
    actual!.pesoFinalG = leerPesoMeta(meta.peso_final ?? meta.peso)
  }
  for (const bruta of lineas) {
    const crudo = bruta.trim()
    if (!crudo) continue
    const h1 = crudo.match(/^#\s+(.+)$/)
    if (h1) {
      nueva(limpiarLinea(h1[1]).replace(/\s*[·|].*$/, ''))
      continue
    }
    const h = crudo.match(/^#{2,6}\s+(.+)$/)
    if (h) {
      seccion = seccionDe(limpiarLinea(h[1]))
      continue
    }
    if (!actual) {
      // Antes de la primera «# Receta»: suele ser la introducción del chat; solo se avisa si parece un alimento.
      if (sinVineta(crudo).vineta) noEntendidas.push(crudo)
      continue
    }
    const tabla = filaTabla(crudo)
    if (tabla === null) continue
    const limpia = limpiarLinea(tabla ?? crudo)
    if (!limpia) continue
    // «raciones: 4», «peso_final: 1800 g» dentro de cada receta
    const kv = limpia.match(/^(raciones|porciones|peso[ _]final|peso cocinado|tiempo|etiquetas)\s*:\s*(.+)$/i)
    if (kv && seccion !== 'ingredientes') {
      const k = claveNorm(kv[1])
      if (k === 'raciones' || k === 'porciones') actual.raciones = aNum(kv[2])
      else if (k.startsWith('peso')) actual.pesoFinalG = leerPesoMeta(kv[2])
      continue
    }
    if (seccion === 'pasos') {
      pasos.get(actual)!.push(sinVineta(limpia).texto)
      continue
    }
    if (seccion === 'ignorar') continue
    const { texto, vineta } = sinVineta(limpia)
    const l = leerLineaAlimento(texto)
    if (l) actual.ingredientes.push(l)
    else if (vineta || seccion === 'ingredientes') noEntendidas.push(crudo)
    // Texto suelto fuera de secciones (una introducción del chat): se ignora sin avisar.
  }
  // Una sola receta con «# Título»: la cabecera aporta raciones y peso final.
  if (hayVarias && recetas.length === 1) {
    recetas[0].raciones ??= meta.raciones ? aNum(meta.raciones) : undefined
    recetas[0].pesoFinalG ??= leerPesoMeta(meta.peso_final ?? meta.peso)
  }
  for (const r of recetas) {
    const p = pasos.get(r)!
    if (p.length) r.pasos = p.map((t, i) => `${i + 1}. ${t}`).join('\n')
  }
  return recetas.filter((r) => r.ingredientes.length > 0 || r.pasos)
}

// ── Planes (IMP-01) ────────────────────────────────────────────────────────

const DIAS_SEMANA = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']

/** «2026-12-01», «01/12/2026» o «1-12-26» → AAAA-MM-DD. */
export function leerFecha(s: string): string | undefined {
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/)
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return undefined
}

/** Título de un día: «Lunes», «Día 3», «2026-12-01»… (undefined si no lo parece). */
function tituloDia(t: string): Omit<DiaPlanMd, 'comidas' | 'valores'> | undefined {
  const n = normalizar(t)
  const fecha = leerFecha(t)
  const i = DIAS_SEMANA.findIndex((d) => n === d || n.startsWith(d + ' '))
  if (i >= 0) return { titulo: t, diaSemana: i + 1, ...(fecha ? { fecha } : {}) }
  if (fecha || /^(dia|day|jornada)\s*\d+/.test(n)) return { titulo: t, ...(fecha ? { fecha } : {}) }
  return undefined
}

const ES_TOTAL = /^(total|totales|subtotal|resumen|suma)\b/

function leerPlan(meta: Record<string, string>, lineas: string[], noEntendidas: string[]): PlanMd {
  const dias: DiaPlanMd[] = []
  let dia: DiaPlanMd | undefined
  let comida: ComidaPlanMd | undefined
  const nuevoDia = (d: Omit<DiaPlanMd, 'comidas'>) => {
    dia = { ...d, comidas: [] }
    dias.push(dia)
    comida = undefined
  }
  for (const bruta of lineas) {
    const crudo = bruta.trim()
    if (!crudo) continue
    const h = crudo.match(/^(#{1,6})\s+(.+)$/)
    if (h) {
      const limpio = limpiarLinea(h[2])
      const partido = partirValores(limpio)
      let { base } = partido
      let valores = partido.valores
      // «Desayuno (450 kcal, P 17 g…)» o «Desayuno – 450 kcal»: sin el separador « · ».
      if (!valores && /\d\s*kcal/i.test(base)) {
        valores = leerValores(base)
        base = base.split(/\s*\(|\s*:\s|\s+[-–—]\s+/)[0]
      }
      const titulo = base.replace(/[:\s]+$/, '')
      // Un título con aspecto de día («# Lunes», «## Día 2», «# 2026-12-01») abre un día, sea del nivel que sea.
      const d = tituloDia(titulo)
      if (d) {
        nuevoDia({ ...d, ...(valores ? { valores } : {}) })
        continue
      }
      if (ES_TOTAL.test(normalizar(titulo))) {
        if (valores && dia && !dia.valores) dia.valores = valores
        comida = undefined
        continue
      }
      if (!dia) nuevoDia({ titulo: 'Día 1' })
      comida = { nombre: titulo, ...(valores ? { valores } : {}), alimentos: [] }
      dia!.comidas.push(comida)
      continue
    }
    const tabla = filaTabla(crudo)
    if (tabla === null) continue
    const limpia = limpiarLinea(tabla ?? crudo)
    if (!limpia) continue
    const { texto, vineta } = sinVineta(limpia)
    // «Total: 450 kcal · P 17 g…» → valores de la comida (o del día).
    if (ES_TOTAL.test(normalizar(texto))) {
      const v = leerValores(texto)
      if (v) {
        const delDia = /\b(dia|diario)\b/.test(normalizar(texto))
        if (comida && !delDia && !comida.valores) comida.valores = v
        else if (dia && !dia.valores) dia.valores = v
        continue
      }
    }
    if (!comida) {
      if (vineta) noEntendidas.push(crudo)
      continue
    }
    const l = leerLineaAlimento(texto)
    if (l) comida.alimentos.push(l)
    else if (vineta || tabla !== undefined) noEntendidas.push(crudo)
  }
  const inicio = leerFecha(meta.inicio ?? meta.fecha ?? '')
  return { ...(inicio ? { inicio } : {}), dias: dias.filter((d) => d.comidas.some((c) => c.alimentos.length > 0)).map((d) => ({ ...d, comidas: d.comidas.filter((c) => c.alimentos.length > 0) })) }
}

/** ¿Hace falta preguntar desde qué día? (algún día sin fecha y el archivo sin «inicio»). */
export const planSinFecha = (p: { inicio?: string; dias: { fecha?: string }[] }) => !p.inicio && p.dias.some((d) => !d.fecha)

/** Día de la semana (1 = lunes … 7 = domingo) de una fecha. */
export const diaSemanaDe = (iso: string) => ((deISO(iso).getDay() + 6) % 7) + 1

/**
 * Día de inicio propuesto cuando el archivo no trae fecha: si el primer día es un día de la semana,
 * el próximo con ese nombre (hoy incluido); si no, mañana.
 */
export function inicioPropuesto(p: { inicio?: string; dias: { diaSemana?: number }[] }, hoy: string): string {
  if (p.inicio) return p.inicio
  const ds = p.dias[0]?.diaSemana
  if (!ds) return sumarDias(hoy, 1)
  return sumarDias(hoy, (ds - diaSemanaDe(hoy) + 7) % 7)
}

/**
 * Fecha de cada día: la escrita en su título; si no, a partir del inicio. Los días de la semana
 * caen en su día («Lunes, Miércoles» → no se pegan); el resto, uno tras otro.
 */
export function fechasPlan(dias: Pick<DiaPlanMd, 'fecha' | 'diaSemana'>[], inicio: string): string[] {
  const r: string[] = []
  let anterior: string | undefined
  for (const d of dias) {
    let f: string
    if (d.fecha) f = d.fecha
    else if (!anterior) f = d.diaSemana ? sumarDias(inicio, (d.diaSemana - diaSemanaDe(inicio) + 7) % 7) : inicio
    else if (d.diaSemana) f = sumarDias(anterior, ((d.diaSemana - diaSemanaDe(anterior) + 6) % 7) + 1)
    else f = sumarDias(anterior, 1)
    r.push(f)
    anterior = f
  }
  return r
}

// ── Objetivos ──────────────────────────────────────────────────────────────

function leerObjetivos(lineas: string[], noEntendidas: string[]): ObjetivosMd {
  const o: ObjetivosMd = { reparto: [] }
  let enReparto = false
  for (const bruta of lineas) {
    const crudo = bruta.trim()
    if (!crudo) continue
    const h = crudo.match(/^#{1,6}\s+(.+)$/)
    if (h) {
      enReparto = /^(reparto|comidas|distribucion)/.test(normalizar(h[1]))
      continue
    }
    const tabla = filaTabla(crudo)
    if (tabla === null) continue
    const { texto } = sinVineta(limpiarLinea(tabla ?? crudo))
    const pct = texto.match(new RegExp(String.raw`^(.+?)\s*:\s*${NUMERO}\s*%$`))
    if (pct) {
      o.reparto.push({ nombre: pct[1].trim(), porcentaje: aNum(pct[2]) })
      continue
    }
    const kv = texto.match(new RegExp(String.raw`^(.+?)\s*:\s*${NUMERO}\s*(kcal|g|gramos)?\b`, 'i'))
    if (kv && !enReparto) {
      const k = normalizar(kv[1])
      const v = aNum(kv[2])
      if (/^(kcal|calorias|energia)/.test(k)) o.kcal = v
      else if (/^proteina/.test(k)) o.proteina = v
      else if (/^(grasa|lipido)/.test(k)) o.grasa = v
      else if (/^(carbohidrato|hidrato|hc|carbs?)/.test(k)) o.carbohidratos = v
      else if (/^fibra/.test(k)) o.fibra = v
      else noEntendidas.push(crudo)
      continue
    }
    const v = leerValores(texto)
    if (v && !enReparto) {
      Object.assign(o, Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)))
      continue
    }
    noEntendidas.push(crudo)
  }
  return o
}

/** Completa el macro que falte a partir de las kcal (o las kcal a partir de los macros). */
export function completarObjetivos(o: ObjetivosMd): { valores?: { kcal: number; proteina: number; grasa: number; carbohidratos: number; fibra?: number }; avisos: string[]; error?: string } {
  const avisos: string[] = []
  let { kcal, proteina, grasa, carbohidratos } = o
  const faltan = [kcal, proteina, grasa, carbohidratos].filter((x) => x === undefined).length
  if (faltan > 1) return { avisos, error: 'Faltan datos: hacen falta las kcal y al menos dos de proteínas, grasas y carbohidratos.' }
  if (kcal === undefined) {
    kcal = Math.round(proteina! * 4 + carbohidratos! * 4 + grasa! * 9)
    avisos.push(`Las kcal no venían: calculadas con los macros (${kcal} kcal).`)
  } else if (proteina === undefined) {
    proteina = Math.max(0, (kcal - carbohidratos! * 4 - grasa! * 9) / 4)
    avisos.push('La proteína no venía: calculada con el resto de las kcal.')
  } else if (grasa === undefined) {
    grasa = Math.max(0, (kcal - carbohidratos! * 4 - proteina * 4) / 9)
    avisos.push('Las grasas no venían: calculadas con el resto de las kcal.')
  } else if (carbohidratos === undefined) {
    carbohidratos = Math.max(0, (kcal - proteina * 4 - grasa * 9) / 4)
    avisos.push('Los carbohidratos no venían: calculados con el resto de las kcal.')
  }
  if (!(kcal >= 1000 && kcal <= 6000)) return { avisos, error: `${kcal} kcal no parece un objetivo diario (entre 1000 y 6000).` }
  const deMacros = proteina! * 4 + carbohidratos! * 4 + grasa! * 9
  if (Math.abs(deMacros - kcal) / kcal > 0.1) avisos.push(`Los macros suman ${Math.round(deMacros)} kcal y el archivo dice ${kcal} kcal (más de un 10 % de diferencia).`)
  const suma = o.reparto.reduce((s, c) => s + c.porcentaje, 0)
  if (o.reparto.length && Math.abs(suma - 100) > 0.5) avisos.push(`El reparto suma ${formatoNumero(suma)} % (debería sumar 100 %): no se aplicará.`)
  return { valores: { kcal, proteina: proteina!, grasa: grasa!, carbohidratos: carbohidratos!, ...(o.fibra ? { fibra: o.fibra } : {}) }, avisos }
}

// ── Alimentos ──────────────────────────────────────────────────────────────

function leerAlimentos(meta: Record<string, string>, lineas: string[], noEntendidas: string[]): DatosEtiqueta[] {
  const lista: DatosEtiqueta[] = []
  let actual: DatosEtiqueta | undefined
  const nuevo = (nombre: string) => {
    actual = { nombre, base: '100g' }
    lista.push(actual)
  }
  if (!lineas.some((l) => /^#\s/.test(l.trim())) && meta.nombre) nuevo(meta.nombre)
  for (const bruta of lineas) {
    const crudo = bruta.trim()
    if (!crudo) continue
    const h = crudo.match(/^#{1,6}\s+(.+)$/)
    if (h) {
      const t = limpiarLinea(h[1])
      if (!/^(informacion nutricional|valores|por 100)/.test(normalizar(t))) nuevo(t)
      continue
    }
    const tabla = filaTabla(crudo)
    if (tabla === null) continue
    const { texto } = sinVineta(limpiarLinea(tabla ?? crudo))
    const kv = texto.match(/^([^:]+):\s*(.+)$/)
    if (!actual || !kv) {
      noEntendidas.push(crudo)
      continue
    }
    const k = normalizar(kv[1])
    const valor = kv[2].trim()
    const n = valor.match(/(\d+(?:[.,]\d+)?)/)
    const num = n ? aNum(n[1]) : undefined
    if (/^base|^por$/.test(k)) actual.base = /ml/i.test(valor) ? '100ml' : '100g'
    else if (/^marca/.test(k)) actual.marca = valor
    else if (/^(codigo|ean|barras)/.test(k)) actual.codigoBarras = valor.replace(/\D/g, '')
    else if (num === undefined) noEntendidas.push(crudo)
    else if (/^(kcal|calorias|energia kcal|energia)$/.test(k) && !/kj/i.test(valor)) actual.kcal = num
    else if (/^(kj|energia kj)$/.test(k) || (/^energia/.test(k) && /kj/i.test(valor))) actual.kj = num
    else if (/saturad/.test(k)) actual.saturadas = num
    else if (/^(grasa|lipido)/.test(k)) actual.grasa = num
    else if (/azucar/.test(k)) actual.azucares = num
    else if (/^(carbohidrato|hidrato|hc)/.test(k)) actual.carbohidratos = num
    else if (/^fibra/.test(k)) actual.fibra = num
    else if (/^proteina/.test(k)) actual.proteina = num
    else if (/^sal$/.test(k)) actual.sal = num
    else if (/^sodio/.test(k)) actual.sal = Math.round(num * 2.5 * 100) / 100
    else if (/^densidad/.test(k)) actual.densidadGml = num
    else noEntendidas.push(crudo)
  }
  return lista
}

// ── Listas de la compra (IMP-03) ──────────────────────────────────────────

function leerLista(lineas: string[]): ElementoListaMd[] {
  const r: ElementoListaMd[] = []
  let seccion: string | undefined
  for (const bruta of lineas) {
    const crudo = bruta.trim()
    const h = crudo.match(/^#{1,6}\s+(.+)$/)
    if (h) {
      seccion = limpiarLinea(h[1]).replace(/[:\s]+$/, '') || undefined
      continue
    }
    const tabla = filaTabla(crudo)
    if (tabla === null) continue
    const m = limpiarLinea(tabla ?? crudo).match(/^(?:[-*•+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+)$/)
    if (!m) continue
    const hecho = m[1]?.toLowerCase() === 'x'
    const texto = partirValores(m[2]).base
    const l = leerLineaAlimento(texto)
    const base = { ...(seccion ? { seccion } : {}), hecho }
    if (l?.cantidad !== undefined && l.unidad) r.push({ nombre: l.nombre, cantidad: l.cantidad, unidad: l.unidad, ...base })
    else {
      const dp = texto.match(/^(.+?)\s*:\s*(.+)$/)
      r.push({ nombre: (dp ? dp[1] : texto).trim(), ...(dp ? { nota: dp[2].trim() } : {}), ...base })
    }
  }
  return r.filter((e) => e.nombre)
}

// ── Entrada principal ──────────────────────────────────────────────────────

export function leerMd(texto: string): LecturaMd {
  const noEntendidas: string[] = []
  const { meta, lineas } = leerCabecera(texto)
  if (!lineas.some((l) => l.trim()) && !Object.keys(meta).length) return { noEntendidas, error: 'El texto está vacío.' }
  const tipo = (meta.tipo ? TIPOS[normalizar(meta.tipo)] : undefined) ?? adivinarTipo(lineas)
  const nombre = meta.nombre
  if (!tipo) return { noEntendidas, nombre, error: 'No sé qué tipo de archivo es. Añade una cabecera con «tipo: plan», «tipo: receta», «tipo: objetivos» o «tipo: alimentos».' }
  if (tipo === 'lista') {
    const lista = leerLista(lineas)
    if (!lista.length) return { noEntendidas, nombre, error: 'No he encontrado ningún elemento («- Plátanos: 1200 g», uno por línea).' }
    return { doc: { tipo, lista }, nombre, noEntendidas }
  }
  if (tipo === 'plan') {
    const plan = leerPlan(meta, lineas, noEntendidas)
    if (!plan.dias.length) return { noEntendidas, nombre, error: 'No he encontrado ninguna comida con alimentos («## Desayuno» seguido de «- Alimento: 60 g»).' }
    return { doc: { tipo, plan }, nombre, noEntendidas }
  }
  if (tipo === 'receta') {
    const recetas = leerRecetas(meta, lineas, noEntendidas)
    if (!recetas.length) return { noEntendidas, nombre, error: 'No he encontrado ninguna receta con ingredientes.' }
    return { doc: { tipo, recetas }, nombre, noEntendidas }
  }
  if (tipo === 'objetivos') return { doc: { tipo, objetivos: leerObjetivos(lineas, noEntendidas) }, nombre, noEntendidas }
  const alimentos = leerAlimentos(meta, lineas, noEntendidas)
  if (!alimentos.length) return { noEntendidas, nombre, error: 'No he encontrado ningún alimento (cada uno empieza con «# Nombre»).' }
  return { doc: { tipo, alimentos }, nombre, noEntendidas }
}

/** ¿Difieren los valores del archivo de los calculados con la base en más de un 10 %? (kcal). */
export function difiereMas10(archivo: ValoresMd | undefined, calculado: Nutrientes): boolean {
  if (archivo?.kcal === undefined) return false
  const base = macrosEntrada(calculado).kcal
  const ref = Math.max(archivo.kcal, base)
  return ref > 20 && Math.abs(archivo.kcal - base) / ref > 0.1
}

// ── Exportar recetas (IMP-04) ───────────────────────────────────────────────

export function textoValores(n: Nutrientes): string {
  const m = macrosEntrada(n)
  return `${numMd(m.kcal)} kcal · P ${numMd(m.proteina)} g · C ${numMd(m.carbohidratos)} g · G ${numMd(m.grasa)} g`
}

const cantidadMd = (i: Ingrediente) => `${numMd(i.cantidad, 1)} ${i.unidad}`

interface RecetaExportable extends DatosReceta {
  nombre: string
  pasos?: string
}

function cuerpoReceta(r: RecetaExportable): string[] {
  const out = ['## Ingredientes', ...r.ingredientes.map((i) => `- ${i.nombre.replace(/:/g, ',')}: ${cantidadMd(i)} · ${textoValores(i.nutrientes)}`)]
  if (r.pasos?.trim()) out.push('', '## Pasos', ...r.pasos.trim().split('\n').map((l, i) => (/^\d+[.)]\s/.test(l) ? l : `${i + 1}. ${l}`)))
  const total = totales(r)
  out.push('', '## Nutrientes', `- Total (${numMd(pesoBase(r))} g) · ${textoValores(total)}`)
  const racion = pesoRacion(r)
  if (r.raciones && racion) out.push(`- Por ración (${numMd(racion)} g) · ${textoValores(escalar(total, 100 / r.raciones))}`)
  out.push(`- Por 100 g · ${textoValores(por100g(r))}`)
  return out
}

/** Una receta en el formato de importación (se puede editar fuera y volver a importar). */
export function exportarRecetaMd(r: RecetaExportable): string {
  const cab = ['---', 'tipo: receta', `nombre: ${r.nombre}`]
  if (r.raciones) cab.push(`raciones: ${r.raciones}`)
  if (r.pesoFinalG) cab.push(`peso_final: ${numMd(r.pesoFinalG)} g`)
  cab.push('---', '')
  return [...cab, ...cuerpoReceta(r), ''].join('\n')
}

/** Varias recetas en un archivo («tipo: recetas», cada una con «# Nombre»). */
export function exportarRecetasMd(rs: RecetaExportable[]): string {
  const out = ['---', 'tipo: recetas', '---']
  for (const r of rs) {
    out.push('', `# ${r.nombre}`)
    if (r.raciones) out.push(`raciones: ${r.raciones}`)
    if (r.pesoFinalG) out.push(`peso_final: ${numMd(r.pesoFinalG)} g`)
    out.push('', ...cuerpoReceta(r))
  }
  return out.join('\n') + '\n'
}

// ── «Copiar instrucciones para tu chat» ─────────────────────────────────────

/** Texto para pegar en un chat de IA y que responda en el formato que la app importa. Sin datos personales. */
export interface DatosInstrucciones {
  objetivo?: { kcal: number; proteina: number; grasa: number; carbohidratos: number }
  comidas: { nombre: string; porcentaje: number }[]
  /** Alimentos que no quieres en el menú. */
  excluidos?: string[]
  /** Días de partido (1 = lunes … 7 = domingo) y, si tu objetivo sube esos días, cuánto. */
  partido?: { dias: number[]; kcalExtra?: number }
}

const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

/** «sábado», «martes y sábado», «lunes, miércoles y viernes». */
export function listaDias(dias: number[]): string {
  const n = [...new Set(dias)].sort((a, b) => a - b).map((d) => NOMBRES_DIA[d - 1])
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}` : (n[0] ?? '')
}

function lineaPartido(p: DatosInstrucciones['partido']): string {
  if (!p?.dias.length) return ''
  const extra =
    p.kcalExtra && p.kcalExtra >= 50
      ? `; esos días mi objetivo sube unas ${Math.round(p.kcalExtra / 10) * 10} kcal, sobre todo de hidratos`
      : '; esos días pon más hidratos alrededor del partido'
  return `Juego partido de fútbol: ${listaDias(p.dias)}${extra}.`
}

export function instruccionesChat(p: DatosInstrucciones): string {
  const o = p.objetivo
  const excluidos = (p.excluidos ?? []).map((x) => x.trim()).filter(Boolean)
  return [
    'Responde SOLO con un bloque Markdown que siga exactamente uno de estos formatos (lo importará mi app de nutrición).',
    'Reglas: cantidades solo en g o ml (peso en crudo salvo que digas lo contrario), una línea por alimento «- Nombre: 120 g», nombres de alimentos genéricos y en español, sin tablas, sin negritas y sin texto antes ni después.',
    o ? `Mis datos: objetivo diario ${Math.round(o.kcal)} kcal · P ${Math.round(o.proteina)} g · C ${Math.round(o.carbohidratos)} g · G ${Math.round(o.grasa)} g.` : '',
    p.comidas.length ? `Mis comidas: ${p.comidas.map((c) => `${c.nombre} (${c.porcentaje} %)`).join(', ')}.` : '',
    excluidos.length ? `No incluyas nunca: ${excluidos.join(', ')}.` : '',
    lineaPartido(p.partido),
    '',
    'MENÚ DE UNO O VARIOS DÍAS (cada día con «# Lunes» o «# Día 1»; cada comida con «##» y sus kcal y macros; usa mis comidas):',
    '---',
    'tipo: plan',
    'nombre: Menú semana 1',
    '---',
    '# Lunes · 2000 kcal · P 140 g · C 220 g · G 60 g',
    `## ${p.comidas[0]?.nombre ?? 'Desayuno'} · 450 kcal · P 20 g · C 60 g · G 12 g`,
    '- Copos de avena: 60 g',
    '- Leche semidesnatada: 250 ml',
    '- Plátano: 120 g',
    `## ${p.comidas[1]?.nombre ?? 'Comida'} · 650 kcal · P 45 g · C 70 g · G 18 g`,
    '- Pechuga de pollo: 150 g',
    '- Arroz blanco (crudo): 70 g',
    '- Aceite de oliva virgen extra: 10 g',
    '# Martes · …',
    '',
    'RECETA (para varias: «tipo: recetas» y cada una empieza con «# Nombre» seguida de «raciones: 4»):',
    '---',
    'tipo: receta',
    'nombre: Lentejas con verduras',
    'raciones: 4',
    'peso_final: 1800 g',
    '---',
    '## Ingredientes',
    '- Lentejas pardinas (crudo): 300 g · 954 kcal · P 70 g · C 147 g · G 5 g',
    '- Aceite de oliva virgen extra: 20 g · 180 kcal · P 0 g · C 0 g · G 20 g',
    '## Pasos',
    '1. Sofreír la verdura con el aceite.',
    '',
    'OBJETIVOS DE UNA DIETA:',
    '---',
    'tipo: objetivos',
    'nombre: Dieta diciembre',
    '---',
    '- kcal: 2300',
    '- proteinas: 160 g',
    '- grasas: 70 g',
    '- carbohidratos: 250 g',
    '- fibra: 30 g',
    '## Reparto',
    ...(p.comidas.length ? p.comidas : [{ nombre: 'Desayuno', porcentaje: 25 }, { nombre: 'Comida', porcentaje: 35 }, { nombre: 'Merienda', porcentaje: 10 }, { nombre: 'Cena', porcentaje: 30 }]).map((c) => `- ${c.nombre}: ${c.porcentaje} %`),
    '',
    'LISTA DE LA COMPRA (por secciones del súper):',
    '---',
    'tipo: lista',
    'nombre: Compra semana 1',
    '---',
    '## Frutería',
    '- Plátanos: 1200 g',
    '## Despensa',
    '- Copos de avena: 500 g',
    '',
    'ALIMENTOS (valores de la etiqueta por 100 g o 100 ml; carbohidratos sin la fibra):',
    '---',
    'tipo: alimentos',
    '---',
    '# Pan de espelta (marca X)',
    '- base: 100 g',
    '- kcal: 250',
    '- grasas: 3,5',
    '- saturadas: 0,6',
    '- carbohidratos: 45',
    '- azucares: 2',
    '- fibra: 6',
    '- proteinas: 10',
    '- sal: 1,1',
    '',
    'Lo que te pido:',
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n')
}
