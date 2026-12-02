import { describe, expect, it } from 'vitest'
import { aCsv, celdaCsv } from './csv'

describe('CSV (CONF-03)', () => {
  it('coma decimal, «;» y comillas cuando hace falta', () => {
    expect(celdaCsv(12.345)).toBe('12,35')
    expect(celdaCsv(80)).toBe('80')
    expect(celdaCsv(undefined)).toBe('')
    expect(celdaCsv('Pan; integral')).toBe('"Pan; integral"')
    expect(celdaCsv('Dice "hola"')).toBe('"Dice ""hola"""')
  })
  it('BOM, cabecera y filas separadas por CRLF', () => {
    expect(aCsv([['a', 'b'], [1.5, 'x']])).toBe('﻿a;b\r\n1,5;x\r\n')
  })
})
