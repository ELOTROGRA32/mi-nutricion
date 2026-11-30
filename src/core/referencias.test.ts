import { describe, expect, it } from 'vitest'
import { esLiquido, referenciasPara } from './referencias'

describe('Referencias orientativas', () => {
  it('pan → rebanada 30 g', () => {
    expect(referenciasPara('Pan integral')[0]).toEqual({ etiqueta: '1 rebanada', gramos: 30 })
  })
  it('excluye falsos positivos', () => {
    expect(referenciasPara('Panceta frita')).toEqual([])
    expect(referenciasPara('Leche condensada, entera, con azúcar').some((r) => r.etiqueta === '1 vaso')).toBe(false)
  })
  it('aceite → cucharada', () => {
    expect(referenciasPara('Aceite de oliva virgen extra').map((r) => r.gramos)).toEqual([10, 5])
  })
  it('sin regla → vacío', () => {
    expect(referenciasPara('Brócoli, crudo')).toEqual([])
  })
})

describe('Líquidos', () => {
  it('bebidas y leche en ml; condensada no', () => {
    expect(esLiquido('Leche, semidesnatada, pasteurizada')).toBe(true)
    expect(esLiquido('Cola', 'Bebidas (no lácteas)')).toBe(true)
    expect(esLiquido('Leche condensada, entera, con azúcar')).toBe(false)
    expect(esLiquido('Arroz')).toBe(false)
  })
})
