/** Utilidades de fechas locales en formato AAAA-MM-DD (sin zonas horarias). */

export function aISO(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dia}`
}

export function deISO(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d, 12) // mediodía: evita saltos por cambio de hora
}

export function sumarDias(iso: string, n: number): string {
  const d = deISO(iso)
  d.setDate(d.getDate() + n)
  return aISO(d)
}

/** Lunes de la semana de la fecha. */
export function lunesDe(iso: string): string {
  const d = deISO(iso)
  const dow = (d.getDay() + 6) % 7 // 0 = lunes
  return sumarDias(iso, -dow)
}

/** Los 7 días (lunes a domingo) de la semana de la fecha. */
export function semanaDe(iso: string): string[] {
  const l = lunesDe(iso)
  return Array.from({ length: 7 }, (_, i) => sumarDias(l, i))
}

/** Días del mes en una cuadrícula que empieza en lunes (null = hueco). */
export function cuadriculaMes(anio: number, mes0: number): (string | null)[] {
  const primero = new Date(anio, mes0, 1, 12)
  const huecos = (primero.getDay() + 6) % 7
  const dias = new Date(anio, mes0 + 1, 0).getDate()
  const celdas: (string | null)[] = Array(huecos).fill(null)
  for (let d = 1; d <= dias; d++) celdas.push(aISO(new Date(anio, mes0, d, 12)))
  return celdas
}

export function relacionConHoy(iso: string, hoy: string): 'pasado' | 'hoy' | 'futuro' {
  return iso < hoy ? 'pasado' : iso > hoy ? 'futuro' : 'hoy'
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const DIAS_CORTOS = ['D', 'L', 'M', 'X', 'J', 'V', 'S']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function nombreDiaCorto(iso: string): string {
  return DIAS_CORTOS[deISO(iso).getDay()]
}

export function nombreMes(mes0: number): string {
  return MESES[mes0]
}

/** "Hoy", "Ayer", "Mañana" o "lunes, 30 de noviembre". */
export function etiquetaFecha(iso: string, hoy: string): string {
  if (iso === hoy) return 'Hoy'
  if (iso === sumarDias(hoy, -1)) return 'Ayer'
  if (iso === sumarDias(hoy, 1)) return 'Mañana'
  const d = deISO(iso)
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`
}

export function minutosDelDia(d: Date): number {
  return d.getHours() * 60 + d.getMinutes()
}
