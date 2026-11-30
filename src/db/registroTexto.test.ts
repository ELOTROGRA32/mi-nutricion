import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NutricionDB } from './db'
import { anadirEntrada, entradasDelDia } from './diario'
import { anadirPropuestas, interpretarYEmparejar, propuestaValida } from './registroTexto'

// Una sola base para todo el archivo (el índice de búsqueda se guarda en memoria).
const d = new NutricionDB(`texto-${Math.random()}`)
beforeAll(async () => {
  await d.open()
})
afterAll(async () => {
  await d.delete()
})

describe('Registro por texto con la base real (IMP-05)', () => {
  it('ejemplo de la especificación → 3 elementos con 200 g, 70 g y 10 g', async () => {
    const p = await interpretarYEmparejar('200 gramos de pollo, 70 de arroz y una cucharada de aceite', d)
    expect(p).toHaveLength(3)
    expect(p.every((x) => x.alimento)).toBe(true)
    expect(p.map((x) => x.cantidad)).toEqual([200, 70, 10])
    expect(p[0].alimento!.nombre.toLowerCase()).toContain('pollo')
    expect(p[2].alimento!.nombre.toLowerCase()).toContain('aceite')
    expect(p.every(propuestaValida)).toBe(true)
  }, 30000)

  it('lo no encontrado queda sin alimento', async () => {
    const [p] = await interpretarYEmparejar('100 g de xqzwv', d)
    expect(p.alimento).toBeUndefined()
    expect(propuestaValida(p)).toBe(false)
  })

  it('prefiere el alimento que ya has usado', async () => {
    const [primera] = await interpretarYEmparejar('100 g de arroz', d)
    const otro = primera.alternativas[2]
    await anadirEntrada({ alimento: otro, cantidad: 80, unidad: 'g', comidaId: 'comida', fecha: '2026-01-01', origen: 'busqueda' }, d)
    const [segunda] = await interpretarYEmparejar('100 g de arroz', d)
    expect(segunda.alimento!.id).toBe(otro.id)
    expect(segunda.conocido).toBe(true)
  })

  it('añade solo los válidos', async () => {
    const p = await interpretarYEmparejar('150 g de pollo, xqzwv', d)
    const ids = await anadirPropuestas(p, { fecha: '2026-11-30', comidaId: 'cena' }, 'texto', d)
    expect(ids).toHaveLength(1)
    const [e] = await entradasDelDia('2026-11-30', d)
    expect(e.origen).toBe('texto')
  })
})

describe('Genéricos y porciones', () => {
  it('nueces, lata de atún y vaso de leche', async () => {
    const p = await interpretarYEmparejar('25 g de nueces, una lata de atún, un vaso de leche', d)
    expect(p[0].alimento!.nombre).toBe('Nuez')
    expect(p[1].alimento!.nombre).toBe('Atún, al natural')
    expect(p[1].cantidad).toBe(60)
    expect(p[2]).toMatchObject({ cantidad: 250, unidad: 'ml' })
    expect(p[2].nota).toMatch(/ml$/)
  })
})
