import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { anadirEntrada, entradasDelDia } from './diario'
import {
  alternarFavorito,
  anadirHabitual,
  anadirSugerencia,
  eliminarHabitual,
  esFavorito,
  guardarComidaHabitual,
  kcalHabitual,
  listarFavoritos,
  listarHabituales,
  recientes,
} from './habitual'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`habitual-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})

const t = ahoraISO()
const al = (id: string, kcal: number): Alimento => ({
  id,
  nombre: id,
  nombreNormalizado: id,
  fuente: 'propio',
  base: '100g',
  nutrientes: { kcal, proteina: 10, grasa: 5, carbohidratosDisponibles: 20 },
  completitud: 4,
  creadoEn: t,
  actualizadoEn: t,
})
const avena = al('avena', 370)
const platano = al('platano', 90)
const pollo = al('pollo', 120)

async function conAlimentos() {
  const d = nuevaDB()
  await d.alimentos.bulkPut([avena, platano, pollo])
  return d
}
const usar = (d: NutricionDB, a: Alimento, comidaId: string, g: number, fecha = '2026-11-30') =>
  anadirEntrada({ alimento: a, cantidad: g, unidad: 'g', comidaId, fecha, origen: 'busqueda' }, d)

describe('Favoritos', () => {
  it('marcar, listar con su cantidad y desmarcar', async () => {
    const d = await conAlimentos()
    expect(await alternarFavorito(avena, 60, 'g', d)).toBe(true)
    expect(await esFavorito('avena', d)).toBe(true)
    const favs = await listarFavoritos(d)
    expect(favs).toHaveLength(1)
    expect(favs[0].cantidad).toBe(60)
    expect(await alternarFavorito(avena, 60, 'g', d)).toBe(false)
    expect(await listarFavoritos(d)).toHaveLength(0)
  })
  it('añadir un favorito con un toque', async () => {
    const d = await conAlimentos()
    await alternarFavorito(platano, 120, 'g', d)
    const [f] = await listarFavoritos(d)
    await anadirSugerencia(f, { fecha: '2026-11-30', comidaId: 'merienda' }, 'favorito', d)
    const [e] = await entradasDelDia('2026-11-30', d)
    expect(e.gramos).toBe(120)
    expect(e.origen).toBe('favorito')
  })
})

describe('Recientes', () => {
  it('primero los de esa comida, sin repetir, con la cantidad habitual', async () => {
    const d = await conAlimentos()
    await usar(d, pollo, 'comida', 150)
    await usar(d, avena, 'desayuno', 50)
    await usar(d, avena, 'desayuno', 70)
    await usar(d, avena, 'desayuno', 60)
    const r = await recientes('desayuno', 8, d)
    expect(r.map((x) => x.alimento.id)).toEqual(['avena', 'pollo'])
    expect(r[0].cantidad).toBe(60) // mediana de 50, 70, 60
  })
})

describe('Comidas habituales', () => {
  it('guardar una comida, añadirla otro día y eliminarla', async () => {
    const d = await conAlimentos()
    await usar(d, avena, 'desayuno', 60, '2026-11-29')
    await usar(d, platano, 'desayuno', 120, '2026-11-29')
    const c = await guardarComidaHabitual('Mi desayuno', '2026-11-29', 'desayuno', d)
    expect(c.items).toHaveLength(2)
    expect(kcalHabitual(c)).toBeCloseTo(370 * 0.6 + 90 * 1.2, 0)
    const ids = await anadirHabitual(c.id, { fecha: '2026-11-30', comidaId: 'desayuno' }, d)
    expect(ids).toHaveLength(2)
    expect((await entradasDelDia('2026-11-30', d)).map((e) => e.gramos).sort()).toEqual([120, 60])
    await eliminarHabitual(c.id, d)
    expect(await listarHabituales(d)).toHaveLength(0)
  })
  it('no se puede guardar una comida vacía', async () => {
    await expect(guardarComidaHabitual('x', '2026-11-30', 'cena', nuevaDB())).rejects.toThrow()
  })
})
