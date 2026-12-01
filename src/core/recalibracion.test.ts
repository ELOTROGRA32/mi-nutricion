import { describe, expect, it } from 'vitest'
import { sumarDias } from './fechas'
import { resumenFase } from './fases'
import { calcularCheckin, macrosPropuesta, ultimoDiaRevision, validarDias, type DiaCheckin } from './recalibracion'

const HASTA = '2026-12-13'
/** Pesajes diarios que bajan `kgSemana` por semana durante `n` días hasta HASTA. */
function pesajes(kgSemana: number, n = 90, inicio = 80) {
  return Array.from({ length: n }, (_, i) => ({ fecha: sumarDias(HASTA, -(n - 1 - i)), kg: inicio - (kgSemana / 7) * i }))
}
function dias(kcal: (i: number) => number, entreno = 0): DiaCheckin[] {
  return Array.from({ length: 14 }, (_, i) => ({ fecha: sumarDias(HASTA, -(13 - i)), kcal: kcal(i), hay: kcal(i) > 0, kcalEntreno: entreno }))
}
const base = { hasta: HASTA, bmr: 1700, modo: 'fijo' as const, tipo: 'perder' as const, ritmoPctSemana: 0.5, objetivoKcal: 2100 }

describe('Revisión semanal (SEG-06, RN-21…24)', () => {
  it('ingesta 2200 y tendencia −0,25 kg/semana → gasto real ≈ 2475', () => {
    const r = calcularCheckin({ ...base, dias: dias(() => 2200), pesajes: pesajes(0.25) })
    expect(r.faltan).toEqual([])
    expect(r.tdeeReal!).toBeGreaterThan(2450)
    expect(r.tdeeReal!).toBeLessThan(2500)
  })

  it('con 4 días válidos en la última semana no propone', () => {
    const r = calcularCheckin({ ...base, dias: dias((i) => (i >= 7 && i < 10 ? 0 : 2200)), pesajes: pesajes(0.25) })
    expect(r.validos7).toBe(4)
    expect(r.propuestaKcal).toBeUndefined()
    expect(r.faltan[0]).toMatch(/4 de 5 días/)
  })

  it('sin 3 pesajes en 14 días no propone', () => {
    const r = calcularCheckin({ ...base, dias: dias(() => 2200), pesajes: [{ fecha: '2026-12-01', kg: 80 }, { fecha: '2026-12-10', kg: 79.8 }] })
    expect(r.faltan.join()).toMatch(/2 de 3 pesajes/)
  })

  it('un día de 600 kcal queda excluido; marcado a mano también', () => {
    const v = validarDias([...dias(() => 2200).slice(0, 12), { fecha: 'a', kcal: 600, hay: true, kcalEntreno: 0 }, { fecha: 'b', kcal: 2100, hay: true, incompletoManual: true, kcalEntreno: 0 }], 1700)
    expect(v[12]).toMatchObject({ valido: false, motivo: 'por debajo del basal' })
    expect(v[13]).toMatchObject({ valido: false, motivo: 'marcado incompleto' })
    expect(validarDias([{ fecha: 'x', kcal: 1100, hay: true, kcalEntreno: 0 }, ...dias(() => 2400)], 1000)[0].motivo).toBe('muy por debajo de lo habitual')
  })

  it('propuesta = gasto suavizado + déficit, limitada a ±150 kcal por semana', () => {
    const r = calcularCheckin({ ...base, dias: dias(() => 2200), pesajes: pesajes(0.25), tdeeAnterior: 2400 })
    expect(r.tdeeSuavizado!).toBeCloseTo(0.5 * 2400 + 0.5 * r.tdeeReal!, 6)
    // déficit 0,5 % de ~78 kg ≈ 430 kcal → ~2010; el objetivo era 2100 → dentro de ±150
    expect(r.propuestaKcal! % 10).toBe(0)
    expect(Math.abs(r.propuestaKcal! - 2100)).toBeLessThanOrEqual(150)
    const lejos = calcularCheckin({ ...base, objetivoKcal: 1700, dias: dias(() => 2200), pesajes: pesajes(0.25) })
    expect(lejos).toMatchObject({ propuestaKcal: 1850, limitada: 'cambio maximo' })
  })

  it('modo entreno: recalibra la base restando la media de kcal de entreno (RN-76)', () => {
    const fijo = calcularCheckin({ ...base, dias: dias(() => 2400), pesajes: pesajes(0.25) })
    const ent = calcularCheckin({ ...base, modo: 'entreno', dias: dias(() => 2400, 200), pesajes: pesajes(0.25) })
    expect(ent.tdeeReal!).toBeCloseTo(fijo.tdeeReal! - 200, 6)
  })

  it('macros de la propuesta: la diferencia va a los carbohidratos', () => {
    expect(macrosPropuesta({ kcal: 2100, proteina: 160, grasa: 70, carbohidratos: 207.5 }, 2000)).toEqual({ kcal: 2000, proteina: 160, grasa: 70, carbohidratos: 182.5 })
    const m = macrosPropuesta({ kcal: 1500, proteina: 160, grasa: 70, carbohidratos: 60 }, 1400)
    expect(m.grasa).toBeLessThan(70)
    expect(m.proteina * 4 + m.grasa * 9 + m.carbohidratos * 4).toBeCloseTo(1400, 6)
  })

  it('día de revisión: el último domingo hasta hoy', () => {
    expect(ultimoDiaRevision('2026-12-01', 0)).toBe('2026-11-29') // martes → domingo anterior
    expect(ultimoDiaRevision('2026-12-06', 0)).toBe('2026-12-06')
  })
})

describe('Resumen de fase (SEG-07)', () => {
  it('peso, días, medias, % en objetivo, top de alimentos y entrenos', () => {
    const ds = dias((i) => (i === 0 ? 0 : 2000 + (i % 2) * 400)).map((d) => ({ ...d, valido: d.hay, proteina: 150, carbohidratos: 200, grasa: 60 }))
    const r = resumenFase({
      inicio: sumarDias(HASTA, -13),
      fin: HASTA,
      dias: ds,
      pesajes: pesajes(0.5, 30),
      objetivoDe: () => ({ kcal: 2100, proteina: 150, carbohidratos: 210, grasa: 65 }),
      entradas: [
        { nombre: 'Arroz', kcal: 300 },
        { nombre: 'arroz ', kcal: 250 },
        { nombre: 'Pollo', kcal: 400 },
      ],
      entrenos: [{ kcal: 500 }, { kcal: 300 }],
    })
    expect(r).toMatchObject({ dias: 14, diasRegistrados: 13, diasValidos: 13, entrenos: { sesiones: 2, kcal: 800 } })
    expect(r.top[0]).toEqual({ nombre: 'Arroz', veces: 2, kcal: 550 })
    expect(r.pctEnObjetivo!).toBeCloseTo((6 / 13) * 100, 6) // los días de 2000 están en ±10 %; los de 2400 no
    expect(r.kgPorSemana!).toBeLessThan(-0.4) // la tendencia suaviza: algo menos que el −0,5 real
    expect(r.kgPorSemana!).toBeGreaterThan(-0.55)
    expect(r.tdeeReal).toBeDefined()
  })
})
