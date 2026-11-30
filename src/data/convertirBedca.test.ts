import { describe, expect, it } from 'vitest'
import { carbohidratosTotales, kcalCalculadas } from '../core/nutricion'
import { bedcaAAlimento, type BedcaCrudo } from './convertirBedca'

// Datos reales de BEDCA (id 2212, acelga cruda), según la descarga de prueba.
const acelga: BedcaCrudo = {
  idFuente: '2212',
  nombre: 'Acelga, cruda',
  nombreNormalizado: 'acelga cruda',
  grupo: 'Verduras, hortalizas y derivados',
  porcionComestible: 0.9,
  n: { energiaKj: 89, proteina: 2.1, grasa: 0.2, carbohidratos: 2.7, fibra: 1, sodio: 170 },
  micros: { calcio: 80, hierro: 2.7 },
}

describe('Conversión de BEDCA', () => {
  it('kJ → kcal', () => {
    expect(bedcaAAlimento(acelga).nutrientes.kcal).toBeCloseTo(89 / 4.184, 6)
  })
  it('carbohidratos disponibles y totales', () => {
    const n = bedcaAAlimento(acelga).nutrientes
    expect(n.carbohidratosDisponibles).toBe(2.7)
    expect(carbohidratosTotales(n)).toBeCloseTo(3.7, 9)
  })
  it('sal a partir del sodio en mg', () => {
    expect(bedcaAAlimento(acelga).nutrientes.sal).toBeCloseTo(0.425, 9)
  })
  it('conserva micronutrientes y calcula la completitud', () => {
    const a = bedcaAAlimento(acelga)
    expect(a.nutrientes.micros?.calcio).toBe(80)
    expect(a.completitud).toBe(8) // 5 campos (P, G, C, fibra, sodio) + energía + 2 micros
    expect(a.id).toBe('bedca-2212')
  })
  it('la energía de BEDCA es coherente con los macros (carbohidratos sin fibra)', () => {
    // Azúcar blanca (id 2642): 1700 kJ, 100 g de carbohidratos → 406 kcal = 100 × 4
    const azucar = bedcaAAlimento({ ...acelga, n: { energiaKj: 1700, carbohidratos: 100 }, micros: {} })
    // 17 kJ/g = 4,06 kcal/g frente al factor 4 kcal/g: diferencia < 2 %
    const rel = Math.abs(azucar.nutrientes.kcal - kcalCalculadas(azucar.nutrientes)) / kcalCalculadas(azucar.nutrientes)
    expect(rel).toBeLessThan(0.02)
  })
})
