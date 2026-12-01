import { describe, expect, it } from 'vitest'
import { escalar } from './nutricion'
import { desglosar, gramosSugeridos, por100g, pesoBase, pesoRacion, reescalar, totales, type Ingrediente } from './recetas'

const ing = (nombre: string, gramos: number, por100: { kcal: number; proteina: number; grasa: number; carbohidratosDisponibles: number }): Ingrediente => ({
  nombre,
  cantidad: gramos,
  unidad: 'g',
  gramos,
  nutrientes: escalar(por100, gramos),
})
const arroz = ing('Arroz', 100, { kcal: 350, proteina: 7, grasa: 1, carbohidratosDisponibles: 77 })
const aceite = ing('Aceite', 10, { kcal: 900, proteina: 0, grasa: 100, carbohidratosDisponibles: 0 })

describe('Recetas (RN-50)', () => {
  it('100 g de arroz + 10 g de aceite con peso final 300 g → por 100 g = totales / 3', () => {
    const r = { ingredientes: [arroz, aceite], pesoFinalG: 300 }
    expect(totales(r).kcal).toBe(440)
    expect(por100g(r).kcal).toBeCloseTo(440 / 3, 6)
  })
  it('sin peso final → base en crudo (110 g)', () => {
    const r = { ingredientes: [arroz, aceite] }
    expect(pesoBase(r)).toBe(110)
    expect(por100g(r).kcal).toBeCloseTo(400, 6)
  })
  it('peso por ración y reescalar de 4 a 6 raciones (× 1,5)', () => {
    const r = { ingredientes: [arroz, aceite], pesoFinalG: 300, raciones: 4 }
    expect(pesoRacion(r)).toBe(75)
    const r6 = reescalar(r, 6)
    expect(r6.ingredientes[0].gramos).toBe(150)
    expect(r6.pesoFinalG).toBe(450)
    expect(totales(r6).kcal).toBeCloseTo(660, 6)
    expect(por100g(r6).kcal).toBeCloseTo(por100g(r).kcal, 6)
  })
})

describe('Gramos sugeridos (RN-51)', () => {
  const p100 = { kcal: 150, proteina: 10, grasa: 5, carbohidratosDisponibles: 16 }
  it('restante de 600 kcal con macros proporcionales → 400 g', () => {
    const s = gramosSugeridos(p100, { kcal: 600, proteina: 40, grasa: 20, carbohidratos: 64 })
    expect(s?.gramos).toBe(400)
    expect(s?.ajusteKcal).toBeCloseTo(1, 6)
  })
  it('se limita a 2 raciones', () => {
    expect(gramosSugeridos(p100, { kcal: 600, proteina: 40, grasa: 20, carbohidratos: 64 }, 150)?.gramos).toBe(300)
  })
  it('sin kcal restantes no sugiere', () => {
    expect(gramosSugeridos(p100, { kcal: -20, proteina: 10, grasa: 0, carbohidratos: 0 })).toBeUndefined()
  })
})

describe('Desglosar', () => {
  it('conserva los totales exactos', () => {
    const r = { ingredientes: [arroz, aceite], pesoFinalG: 300 }
    const partes = desglosar(r, 150)
    expect(partes[0].gramos).toBe(50)
    expect(partes.reduce((s, i) => s + i.nutrientes.kcal, 0)).toBeCloseTo((por100g(r).kcal * 150) / 100, 6)
  })
})
