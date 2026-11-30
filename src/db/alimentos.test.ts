import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { buscarAlimentos, buscarPorCodigo, cargarBaseAlimentos, invalidarIndice, offAAlimento } from './alimentos'
import { NutricionDB } from './db'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`alim-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  invalidarIndice()
  for (const d of bases.splice(0)) await d.delete()
})

describe('Carga de la base BEDCA', () => {
  it('carga los 955 alimentos la primera vez y no repite', async () => {
    const d = nuevaDB()
    expect(await cargarBaseAlimentos(d)).toBe(955)
    expect(await d.alimentos.count()).toBe(955)
    expect(await cargarBaseAlimentos(d)).toBe(0)
  })
  it('busca en la base local', async () => {
    const d = nuevaDB()
    await cargarBaseAlimentos(d)
    const r = await buscarAlimentos('lentejas cocidas', 5, d)
    expect(r[0].item.nombre).toBe('Lenteja, hervida')
    expect(r[0].item.nutrientes.kcal).toBeGreaterThan(50)
  })
})

describe('Open Food Facts', () => {
  const producto = {
    product_name: 'Pimientos del piquillo',
    brands: 'Alsur, Otra',
    nutriments: {
      'energy-kcal_100g': 50,
      proteins_100g: 1,
      fat_100g: 0.2,
      carbohydrates_100g: 11,
      fiber_100g: 1.5,
      salt_100g: '0,8',
    },
  }
  it('convierte un producto', () => {
    const a = offAAlimento('8420303400037', producto)!
    expect(a.nombre).toBe('Pimientos del piquillo')
    expect(a.marca).toBe('Alsur')
    expect(a.nutrientes.carbohidratosDisponibles).toBe(11)
    expect(a.nutrientes.sal).toBe(0.8)
    expect(a.fuente).toBe('off')
  })
  it('sin energía o sin nombre no se acepta', () => {
    expect(offAAlimento('1', { product_name: 'X', nutriments: {} })).toBeNull()
  })
  it('guarda en caché: la segunda vez no consulta Internet', async () => {
    const d = nuevaDB()
    let llamadas = 0
    const falso = async () => {
      llamadas++
      return producto
    }
    const r1 = await buscarPorCodigo('8420303400037', d, falso)
    const r2 = await buscarPorCodigo('8420303400037', d, falso)
    expect(r1).toMatchObject({ estado: 'encontrado', origen: 'off' })
    expect(r2).toMatchObject({ estado: 'encontrado', origen: 'local' })
    expect(llamadas).toBe(1)
  })
  it('no encontrado y sin conexión', async () => {
    const d = nuevaDB()
    expect(await buscarPorCodigo('0000', d, async () => null)).toEqual({ estado: 'no_encontrado' })
    expect(
      await buscarPorCodigo('0001', d, async () => {
        throw new Error('red')
      }),
    ).toEqual({ estado: 'sin_conexion' })
  })
})
