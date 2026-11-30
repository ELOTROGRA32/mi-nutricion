import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { actualizarEntrada, anadirEntrada, cantidadHabitual, eliminarEntrada, entradasDelDia, restaurarEntrada } from './diario'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`diario-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})

const t = ahoraISO()
const pan: Alimento = {
  id: 'pan',
  nombre: 'Pan integral',
  nombreNormalizado: 'pan integral',
  fuente: 'bedca',
  base: '100g',
  nutrientes: { kcal: 252, proteina: 12, grasa: 4, carbohidratosDisponibles: 43, fibra: 7 },
  completitud: 5,
  creadoEn: t,
  actualizadoEn: t,
}
const leche: Alimento = { ...pan, id: 'leche', nombre: 'Leche', nombreNormalizado: 'leche', densidadGml: 1.03, nutrientes: { kcal: 46, proteina: 3.2, grasa: 1.6, carbohidratosDisponibles: 4.7 } }

describe('Diario: añadir, borrar, deshacer y editar', () => {
  it('añade con copia de nutrientes y registra el uso', async () => {
    const d = nuevaDB()
    await d.alimentos.add(pan)
    const e = await anadirEntrada({ alimento: pan, cantidad: 45, unidad: 'g', comidaId: 'desayuno', fecha: '2026-11-30', origen: 'busqueda' }, d)
    expect(e.nutrientes.kcal).toBeCloseTo(113.4, 6)
    expect(await d.usos.count()).toBe(1)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(1)
  })
  it('ml se convierte a gramos con la densidad', async () => {
    const d = nuevaDB()
    const e = await anadirEntrada({ alimento: leche, cantidad: 250, unidad: 'ml', comidaId: 'desayuno', fecha: '2026-11-30', origen: 'busqueda' }, d)
    expect(e.gramos).toBeCloseTo(257.5, 6)
    expect(e.nutrientes.kcal).toBeCloseTo(46 * 2.575, 6)
  })
  it('borrar y deshacer', async () => {
    const d = nuevaDB()
    const e = await anadirEntrada({ alimento: pan, cantidad: 40, unidad: 'g', comidaId: 'cena', fecha: '2026-11-30', origen: 'busqueda' }, d)
    await eliminarEntrada(e.id, d)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(0)
    await restaurarEntrada(e.id, d)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(1)
  })
  it('editar la cantidad recalcula desde el alimento; mover de comida', async () => {
    const d = nuevaDB()
    await d.alimentos.add(pan)
    const e = await anadirEntrada({ alimento: pan, cantidad: 40, unidad: 'g', comidaId: 'cena', fecha: '2026-11-30', origen: 'busqueda' }, d)
    const n = await actualizarEntrada(e.id, { cantidad: 100, comidaId: 'comida' }, d)
    expect(n?.nutrientes.kcal).toBeCloseTo(252, 6)
    expect(n?.comidaId).toBe('comida')
  })
  it('editar sin el alimento en la base escala la copia', async () => {
    const d = nuevaDB()
    const e = await anadirEntrada({ alimento: pan, cantidad: 50, unidad: 'g', comidaId: 'cena', fecha: '2026-11-30', origen: 'busqueda' }, d)
    const n = await actualizarEntrada(e.id, { cantidad: 100 }, d)
    expect(n?.nutrientes.kcal).toBeCloseTo(252, 6)
  })
  it('cantidad habitual = mediana de los últimos usos', async () => {
    const d = nuevaDB()
    for (const g of [50, 60, 60]) await anadirEntrada({ alimento: pan, cantidad: g, unidad: 'g', comidaId: 'desayuno', fecha: '2026-11-30', origen: 'busqueda' }, d)
    expect(await cantidadHabitual('pan', 'desayuno', d)).toBe(60)
    expect(await cantidadHabitual('otro', undefined, d)).toBeUndefined()
  })
})
