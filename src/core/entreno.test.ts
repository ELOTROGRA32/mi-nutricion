import { describe, expect, it } from 'vitest'
import { cargaSesion, interpolar, kcalNetas, metDeSesion, objetivoConEntreno, ritmoMinKm } from './entreno'

const base = { kcal: 2200, proteina: 128, grasa: 73, carbohidratos: 265 }

describe('METs y kcal netas (RN-70…72)', () => {
  it('partido de 90 min con 75 kg → 956 kcal (ENT-03)', () => {
    expect(kcalNetas(metDeSesion({ tipo: 'futbol', modalidad: 'partido', minutos: 90 }), 75, 90)).toBeCloseTo(956.25, 1)
  })
  it('entrenamiento de fútbol de 75 min → 563 kcal', () => {
    expect(Math.round(kcalNetas(metDeSesion({ tipo: 'futbol', modalidad: 'entrenamiento', minutos: 75 }), 75, 75))).toBe(563)
  })
  it('fuerza moderada 60 min con 80 kg → 200 kcal (ENT-01)', () => {
    expect(kcalNetas(metDeSesion({ tipo: 'fuerza', intensidad: 'moderada', minutos: 60 }), 80, 60)).toBe(200)
  })
  it('10 km en 60 min → MET ≈ 9,3 → 623 kcal con 75 kg (ENT-02)', () => {
    const met = metDeSesion({ tipo: 'cardio', subtipo: 'correr', minutos: 60, distanciaKm: 10 })
    expect(met).toBeCloseTo(9.4, 0)
    expect(kcalNetas(met, 75, 60)).toBeGreaterThan(610)
    expect(kcalNetas(met, 75, 60)).toBeLessThan(640)
  })
  it('sin distancia → MET por intensidad', () => {
    expect(metDeSesion({ tipo: 'cardio', subtipo: 'correr', minutos: 30, intensidad: 'moderada' })).toBe(9.3)
    expect(metDeSesion({ tipo: 'cardio', subtipo: 'natacion', minutos: 30, intensidad: 'intensa' })).toBe(9.8)
  })
  it('la natación ignora la distancia', () => {
    expect(metDeSesion({ tipo: 'cardio', subtipo: 'natacion', minutos: 30, distanciaKm: 1, intensidad: 'suave' })).toBe(5.8)
  })
  it('interpolación: fuera de la tabla se queda en el extremo', () => {
    const t: [number, number][] = [
      [5, 5],
      [10, 10],
    ]
    expect(interpolar(t, 2)).toBe(5)
    expect(interpolar(t, 7.5)).toBe(7.5)
    expect(interpolar(t, 20)).toBe(10)
  })
  it('caminar a 5 km/h ≈ 3,8 MET', () => {
    expect(metDeSesion({ tipo: 'cardio', subtipo: 'caminar', minutos: 60, distanciaKm: 5 })).toBeCloseTo(3.8, 0)
  })
  it('MET ≤ 1 no da kcal negativas', () => {
    expect(kcalNetas(0.9, 80, 60)).toBe(0)
  })
  it('ritmo y carga', () => {
    expect(ritmoMinKm(10, 50)).toBe(5)
    expect(ritmoMinKm(undefined, 50)).toBeUndefined()
    expect(cargaSesion(7, 90)).toBe(630)
    expect(cargaSesion(undefined, 90)).toBeUndefined()
  })
})

describe('Objetivo del día con entrenamiento (RN-74, RN-75, RN-77)', () => {
  it('modo entreno: base 2200 + partido 956 × 0,75 = 2917; el extra va a los carbohidratos', () => {
    const o = objetivoConEntreno(base, 956, 0.75, 'entreno')
    expect(o.kcal).toBe(2917)
    expect(o.carbohidratos).toBeCloseTo(265 + 717 / 4, 6)
    expect(o.proteina).toBe(128)
    expect(o.grasa).toBe(73)
    expect(o.extra).toBe(717)
  })
  it('modo fijo: registrar un partido no cambia el objetivo', () => {
    expect(objetivoConEntreno(base, 956, 0.75, 'fijo')).toEqual({ ...base, extra: 0 })
  })
  it('el factor se limita entre 0,5 y 1', () => {
    expect(objetivoConEntreno(base, 400, 2, 'entreno').extra).toBe(400)
    expect(objetivoConEntreno(base, 400, 0.1, 'entreno').extra).toBe(200)
  })
  it('sin entreno → base', () => {
    expect(objetivoConEntreno(base, 0, 0.75, 'entreno').extra).toBe(0)
  })
})
