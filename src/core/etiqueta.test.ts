import { describe, expect, it } from 'vitest'
import { convertirCantidad } from './nutricion'
import { validarEtiqueta, type DatosEtiqueta } from './etiqueta'

// Etiqueta típica de una bebida de almendras sin azúcar (por 100 ml).
const almendra: DatosEtiqueta = {
  nombre: 'Bebida de almendras sin azúcar',
  base: '100ml',
  kcal: 13,
  grasa: 1.1,
  saturadas: 0.1,
  carbohidratos: 0,
  azucares: 0,
  fibra: 0.4,
  proteina: 0.4,
  sal: 0.13,
}

describe('Validación de la etiqueta', () => {
  it('etiqueta correcta', () => {
    const r = validarEtiqueta(almendra)
    expect(r.errores).toEqual({})
    expect(r.nutrientes?.kcal).toBe(13)
    expect(r.nutrientes?.carbohidratosDisponibles).toBe(0)
  })
  it('energía en kJ se convierte a kcal', () => {
    const r = validarEtiqueta({ ...almendra, kcal: undefined, kj: 54 })
    expect(r.nutrientes?.kcal).toBeCloseTo(54 / 4.184, 6)
  })
  it('campos obligatorios y coherencia', () => {
    const r = validarEtiqueta({ nombre: '', base: '100g', grasa: 5, saturadas: 6, carbohidratos: 10, azucares: 12 })
    expect(Object.keys(r.errores).sort()).toEqual(['azucares', 'kcal', 'nombre', 'proteina', 'saturadas'])
  })
  it('aviso si las kcal no cuadran (no bloquea)', () => {
    const r = validarEtiqueta({ ...almendra, kcal: 80 })
    expect(r.nutrientes).toBeDefined()
    expect(r.avisos).toHaveLength(1)
  })
  it('código de barras solo con cifras', () => {
    expect(validarEtiqueta({ ...almendra, codigoBarras: '84A1' }).errores.codigoBarras).toBeDefined()
  })
})

describe('Cantidades por 100 ml', () => {
  it('250 ml de un alimento por 100 ml', () => {
    expect(convertirCantidad('100ml', 1.03, 250, 'ml')).toEqual({ gramos: 257.5, enBase: 250 })
  })
  it('en gramos sobre un alimento por 100 ml usa la densidad', () => {
    expect(convertirCantidad('100ml', 1.03, 103, 'g').enBase).toBeCloseTo(100, 9)
  })
  it('alimento por 100 g en ml', () => {
    expect(convertirCantidad('100g', 1.03, 100, 'ml')).toEqual({ gramos: 103, enBase: 103 })
  })
})
