import { describe, expect, it } from 'vitest'
import { gramosPorcion, interpretarElemento, interpretarTexto, separar } from './interprete'
import { referenciasPara } from './referencias'

describe('Intérprete de texto (IMP-05)', () => {
  it('ejemplo de la especificación', () => {
    const r = interpretarTexto('200 gramos de pollo, 70 de arroz y una cucharada de aceite')
    expect(r.map((e) => e.nombre)).toEqual(['pollo', 'arroz', 'aceite'])
    expect(r[0]).toMatchObject({ cantidad: 200, unidad: 'g' })
    expect(r[1]).toMatchObject({ cantidad: 70, unidad: 'g' })
    expect(r[2].porcion).toEqual({ n: 1, tipo: 'cucharada' })
    expect(gramosPorcion(r[2].porcion!, referenciasPara('Aceite de oliva'))?.gramos).toBe(10)
  })
  it('separadores y decimales con coma', () => {
    expect(separar('1,5 kg de patatas, 2 huevos\nleche 250 ml; pan')).toEqual(['1,5 kg de patatas', '2 huevos', 'leche 250 ml', 'pan'])
    expect(interpretarElemento('1,5 kg de patatas')).toMatchObject({ nombre: 'patatas', cantidad: 1500, unidad: 'g' })
  })
  it('formas de decir la cantidad', () => {
    expect(interpretarElemento('250ml de leche')).toMatchObject({ nombre: 'leche', cantidad: 250, unidad: 'ml' })
    expect(interpretarElemento('250 ml leche semidesnatada')).toMatchObject({ nombre: 'leche semidesnatada', cantidad: 250, unidad: 'ml' })
    expect(interpretarElemento('pechuga de pollo 180 g')).toMatchObject({ nombre: 'pechuga de pollo', cantidad: 180 })
    expect(interpretarElemento('doscientos gramos de arroz')).toMatchObject({ nombre: 'arroz', cantidad: 200 })
    expect(interpretarElemento('medio litro de leche')).toMatchObject({ nombre: 'leche', cantidad: 500, unidad: 'ml' })
  })
  it('unidades y porciones', () => {
    expect(interpretarElemento('2 huevos')).toMatchObject({ nombre: 'huevos', porcion: { n: 2 } })
    expect(gramosPorcion({ n: 2 }, referenciasPara('Huevo de gallina'))?.gramos).toBe(110)
    expect(interpretarElemento('un par de rebanadas de pan')).toMatchObject({ nombre: 'pan', porcion: { n: 2, tipo: 'rebanada' } })
    expect(interpretarElemento('un vaso de leche').porcion).toEqual({ n: 1, tipo: 'vaso' })
  })
  it('sin referencia ni cantidad → hay que pedir los gramos', () => {
    expect(gramosPorcion({ n: 1 }, referenciasPara('Kiwi'))).toBeUndefined()
    expect(interpretarElemento('ensalada')).toEqual({ original: 'ensalada', nombre: 'ensalada' })
  })
})
