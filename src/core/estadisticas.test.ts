import { describe, expect, it } from 'vitest'
import { sumarDias } from './fechas'
import { enObjetivo, rachas, resumirPeriodo, topAlimentos, type DiaEstadistica } from './estadisticas'

const HOY = '2026-12-14'
const OBJ = { kcal: 2000, proteina: 150, carbohidratos: 200, grasa: 70, fibra: 25 }
function dia(i: number, kcal: number, extra: Partial<DiaEstadistica> = {}): DiaEstadistica {
  return { fecha: sumarDias(HOY, i), hay: kcal > 0, kcal, proteina: 150, carbohidratos: 200, grasa: 70, fibra: 20, kcalEntreno: 0, sesiones: 0, objetivo: OBJ, ...extra }
}

describe('Resumen del periodo (SEG-05)', () => {
  it('medias sin los días vacíos, ni los incompletos, ni hoy; adherencia y semanas', () => {
    const dias = [dia(-6, 2000), dia(-5, 0), dia(-4, 2400), dia(-3, 1000, { incompleto: true }), dia(-2, 1900, { sesiones: 1, kcalEntreno: 300 }), dia(-1, 2100), dia(0, 500)]
    const r = resumirPeriodo(dias, HOY)
    expect(r).toMatchObject({ dias: 7, diasCerrados: 6, diasRegistrados: 4, diasEnRango: 3, entreno: { sesiones: 1, kcal: 300, dias: 1 } })
    expect(r.medias!.kcal).toBe((2000 + 2400 + 1900 + 2100) / 4)
    expect(r.objetivoMedio!.kcal).toBe(2000)
    expect(r.semanas).toHaveLength(1)
    expect(r.semanas[0]).toMatchObject({ dias: 4, kcal: r.medias!.kcal })
  })

  it('un periodo vacío no da medias', () => {
    const r = resumirPeriodo([dia(-1, 0), dia(0, 0)], HOY)
    expect(r.medias).toBeUndefined()
    expect(r.diasRegistrados).toBe(0)
  })

  it('las medias cuadran con la suma de los diarios en un año (y rápido)', () => {
    const dias = Array.from({ length: 365 }, (_, i) => dia(i - 365, 1500 + (i % 10) * 100))
    const t = performance.now()
    const r = resumirPeriodo(dias, HOY)
    expect(performance.now() - t).toBeLessThan(1000)
    expect(r.medias!.kcal).toBeCloseTo(dias.reduce((s, d) => s + d.kcal, 0) / 365, 6)
    expect(r.semanas.length).toBe(53)
  })
})

describe('Alimentos que más aportan', () => {
  it('agrupa por nombre y calcula el % del total', () => {
    const e = (nombre: string, proteina: number) => ({ nombre, kcal: 100, proteina, carbohidratos: 0, grasa: 0, fibra: 0 })
    const t = topAlimentos([e('Pollo', 30), e('pollo ', 30), e('Huevo', 12), e('Arroz', 0)], 'proteina')
    expect(t.map((x) => x.nombre)).toEqual(['Pollo', 'Huevo'])
    expect(t[0]).toMatchObject({ total: 60, veces: 2 })
    expect(t[0].pct).toBeCloseTo((60 / 72) * 100, 6)
  })
})

describe('Rachas (SEG-08, RN-25)', () => {
  it('días registrados: hoy sin registrar todavía no rompe la racha', () => {
    const dias = [dia(-5, 2000), dia(-4, 0), dia(-3, 2000), dia(-2, 2000), dia(-1, 2000), dia(0, 0)]
    expect(rachas(dias, HOY).registro).toEqual({ actual: 3, mejor: 3 })
    expect(rachas([...dias.slice(0, 5), dia(0, 300)], HOY).registro).toEqual({ actual: 4, mejor: 4 })
  })

  it('un día marcado incompleto corta la racha de registro; la mejor se conserva', () => {
    const dias = [dia(-6, 2000), dia(-5, 2000), dia(-4, 2000), dia(-3, 2000, { incompleto: true }), dia(-2, 2000), dia(-1, 2000)]
    expect(rachas(dias, HOY).registro).toEqual({ actual: 2, mejor: 3 })
  })

  it('día en objetivo exige kcal en rango y proteína ≥ 90 %', () => {
    expect(enObjetivo(dia(-1, 2100))).toBe(true)
    expect(enObjetivo(dia(-1, 2100, { proteina: 120 }))).toBe(false)
    expect(enObjetivo(dia(-1, 2500))).toBe(false)
    const dias = [dia(-3, 2000), dia(-2, 2500), dia(-1, 2050), dia(0, 800)]
    expect(rachas(dias, HOY).objetivo).toEqual({ actual: 1, mejor: 1 })
  })
})
