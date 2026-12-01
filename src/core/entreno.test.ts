import { describe, expect, it } from 'vitest'
import { actividadDe, interpolar, kcalNetas, kcalPrudentes, metDe, nombreSesion, objetivoConEntreno, ritmoMinKm } from './entreno'

const base = { kcal: 2200, proteina: 128, grasa: 73, carbohidratos: 265 }

describe('METs y kcal netas (RN-70…72, D16)', () => {
  it('partido de 90 min con 75 kg → 956 kcal netas', () => {
    expect(kcalNetas(metDe('partido', 90), 75, 90)).toBeCloseTo(956.25, 1)
  })
  it('Speediance 60 min con 80 kg → 200 kcal netas (fuerza moderada, MET 3,5)', () => {
    expect(kcalNetas(metDe('speediance', 60), 80, 60)).toBe(200)
  })
  it('correr 10 km en 60 min → MET ≈ 9,3 por velocidad', () => {
    expect(metDe('correr', 60, 10)).toBeCloseTo(9.4, 0)
  })
  it('correr sin distancia → trote (7,5), más bajo que a 10 km/h', () => {
    expect(metDe('correr', 30)).toBe(7.5)
  })
  it('bici sin distancia → paseo (5,8); con 24 km en 1 h → ≈ 10', () => {
    expect(metDe('bici', 60)).toBe(5.8)
    expect(metDe('bici', 60, 24)).toBeCloseTo(10, 0)
  })
  it('el partido y Speediance ignoran la distancia', () => {
    expect(metDe('partido', 90, 10)).toBe(9.5)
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
  it('MET ≤ 1 no da kcal negativas; ritmo', () => {
    expect(kcalNetas(0.9, 80, 60)).toBe(0)
    expect(ritmoMinKm(10, 50)).toBe(5)
  })
})

describe('Estimación prudente (D16)', () => {
  it('cuenta el 75 % y redondea hacia abajo a 5: 956 → 715', () => {
    expect(kcalPrudentes(956.25, 0.75)).toBe(715)
  })
  it('nunca cuenta más de lo calculado y el factor se limita a 50–100 %', () => {
    expect(kcalPrudentes(203, 1)).toBe(200)
    expect(kcalPrudentes(400, 2)).toBe(400)
    expect(kcalPrudentes(400, 0.1)).toBe(200)
  })
})

describe('Objetivo del día con entrenamiento (RN-74, RN-75, RN-77)', () => {
  it('modo entreno: base 2200 + 715 = 2915; todo a carbohidratos', () => {
    const o = objetivoConEntreno(base, 715, 'entreno')
    expect(o.kcal).toBe(2915)
    expect(o.carbohidratos).toBeCloseTo(265 + 715 / 4, 6)
    expect(o.proteina).toBe(128)
    expect(o.grasa).toBe(73)
    expect(o.extra).toBe(715)
  })
  it('modo fijo: no cambia el objetivo', () => {
    expect(objetivoConEntreno(base, 715, 'fijo')).toEqual({ ...base, extra: 0 })
  })
  it('sin entreno → base', () => {
    expect(objetivoConEntreno(base, 0, 'entreno').extra).toBe(0)
  })
})

describe('Sesiones de la v0.12.0', () => {
  it('se reconocen o reciben un nombre genérico', () => {
    expect(actividadDe({ tipo: 'futbol', modalidad: 'partido' })).toBe('partido')
    expect(actividadDe({ tipo: 'cardio', subtipo: 'natacion' })).toBeUndefined()
    expect(nombreSesion({ tipo: 'cardio', subtipo: 'natacion' })).toBe('Cardio')
    expect(nombreSesion({ tipo: 'futbol', modalidad: 'pachanga' })).toBe('Fútbol (pachanga)')
    expect(nombreSesion({ tipo: 'fuerza', subtipo: 'speediance' })).toBe('Speediance')
  })
})
