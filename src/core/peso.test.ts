import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { NutricionDB } from '../db/db'
import { deshacerPeso, eliminarPeso, listarPesos, pesoDelDia, registrarPeso } from '../db/peso'
import { sumarDias } from './fechas'
import { cambioSemanal, serieTendencia, validarPeso } from './peso'

const dias = (desde: string, kgs: (number | null)[]) =>
  kgs.flatMap((kg, i) => (kg === null ? [] : [{ fecha: sumarDias(desde, i), kg }]))

describe('Tendencia del peso (RN-20)', () => {
  it('un día aislado de +1,5 kg sube la tendencia menos de 0,2 kg', () => {
    const s = serieTendencia(dias('2026-11-01', [80, 80, 80, 81.5, 80, 80]))
    const antes = s[2].tendencia
    expect(s[3].tendencia - antes).toBeLessThan(0.2)
    expect(s[3].tendencia - antes).toBeCloseTo(0.15, 5)
  })
  it('un hueco de 5 días mantiene la tendencia sin saltos', () => {
    const s = serieTendencia(dias('2026-11-01', [80, 79.8, null, null, null, null, null, 79.5]))
    expect(s).toHaveLength(8)
    for (let i = 2; i <= 6; i++) expect(s[i].tendencia).toBe(s[1].tendencia)
    expect(Math.abs(s[7].tendencia - s[6].tendencia)).toBeLessThan(0.1)
  })
  it('se extiende hasta hoy y calcula el cambio semanal', () => {
    const s = serieTendencia(dias('2026-11-01', [80, 79.9, 79.8, 79.7, 79.6, 79.5, 79.4, 79.3, 79.2]), '2026-11-12')
    expect(s[s.length - 1].fecha).toBe('2026-11-12')
    expect(cambioSemanal(s)!).toBeLessThan(0)
    expect(cambioSemanal(s.slice(0, 5))).toBeUndefined()
  })
  it('validación', () => {
    expect(validarPeso(undefined)).toBeDefined()
    expect(validarPeso(10)).toBeDefined()
    expect(validarPeso(78.4)).toBeUndefined()
  })
})

describe('Registros de peso', () => {
  const bases: NutricionDB[] = []
  afterEach(async () => {
    for (const d of bases.splice(0)) await d.delete()
  })
  it('uno por día, sustituir, deshacer y eliminar', async () => {
    const d = new NutricionDB(`peso-${Math.random()}`)
    bases.push(d)
    const r1 = await registrarPeso('2026-11-30', 80.2, d)
    const r2 = await registrarPeso('2026-11-30', 79.9, d)
    expect(r2.anterior).toBe(80.2)
    expect((await listarPesos(d)).map((p) => p.kg)).toEqual([79.9])
    await deshacerPeso(r2, d)
    expect((await pesoDelDia('2026-11-30', d))!.kg).toBe(80.2)
    await deshacerPeso(r1, d)
    expect(await listarPesos(d)).toHaveLength(0)
    const r3 = await registrarPeso('2026-12-01', 79, d)
    await eliminarPeso(r3.id, d)
    expect(await pesoDelDia('2026-12-01', d)).toBeUndefined()
  })
})
