/**
 * CSV para abrir en Excel o Numbers en español (CONF-03): separador «;», coma decimal y BOM UTF-8.
 */
export type Celda = string | number | undefined | null

export function celdaCsv(v: Celda): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return ''
    return String(Math.round(v * 100) / 100).replace('.', ',')
  }
  return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/** Filas → texto CSV (la primera fila es la cabecera). */
export function aCsv(filas: Celda[][]): string {
  return '﻿' + filas.map((f) => f.map(celdaCsv).join(';')).join('\r\n') + '\r\n'
}
