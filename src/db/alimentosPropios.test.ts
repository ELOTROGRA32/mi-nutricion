import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { buscarAlimentos, buscarPorCodigo, cargarBaseAlimentos, crearAlimentoPropio, invalidarIndice } from './alimentos'
import { NutricionDB } from './db'
import { anadirEntrada } from './diario'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`propios-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  invalidarIndice()
  for (const d of bases.splice(0)) await d.delete()
})

const etiqueta = {
  nombre: 'Bebida de almendras sin azúcar',
  marca: 'Marca X',
  codigoBarras: '8412345678901',
  base: '100ml' as const,
  kcal: 13,
  grasa: 1.1,
  carbohidratos: 0,
  proteina: 0.4,
}

describe('Alimentos propios', () => {
  it('se guarda y luego se encuentra buscando y escaneando (sin conexión)', async () => {
    const d = nuevaDB()
    await crearAlimentoPropio(etiqueta, d)
    const r = await buscarAlimentos('bebida almendras', 5, d)
    expect(r[0].item.nombre).toBe('Bebida de almendras sin azúcar')
    const sinRed = async () => {
      throw new Error('sin red')
    }
    expect(await buscarPorCodigo('8412345678901', d, sinRed)).toMatchObject({ estado: 'encontrado', origen: 'local' })
  })
  it('registrar 250 ml usa los valores por 100 ml', async () => {
    const d = nuevaDB()
    const a = await crearAlimentoPropio(etiqueta, d)
    const e = await anadirEntrada({ alimento: a, cantidad: 250, unidad: 'ml', comidaId: 'desayuno', fecha: '2026-11-30', origen: 'busqueda' }, d)
    expect(e.nutrientes.kcal).toBeCloseTo(32.5, 9)
    expect(e.gramos).toBe(250)
  })
  it('volver a crear con el mismo código actualiza el mismo alimento', async () => {
    const d = nuevaDB()
    const a1 = await crearAlimentoPropio(etiqueta, d)
    const a2 = await crearAlimentoPropio({ ...etiqueta, kcal: 15 }, d)
    expect(a2.id).toBe(a1.id)
    expect((await d.alimentos.get(a1.id))?.nutrientes.kcal).toBe(15)
  })
  it('datos no válidos lanzan error', async () => {
    await expect(crearAlimentoPropio({ nombre: '', base: '100g' }, nuevaDB())).rejects.toThrow()
  })
})

describe('Búsqueda de bebidas vegetales en BEDCA', () => {
  it('«bebida de almendras» encuentra «Leche de almendra»', async () => {
    const d = nuevaDB()
    await cargarBaseAlimentos(d)
    const r = await buscarAlimentos('bebida de almendras', 5, d)
    expect(r.map((x) => x.item.nombre)).toContain('Leche de almendra')
  })
})
