import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { diasDesde, estadoLote, por100gLote } from '../core/lotes'
import { escalar } from '../core/nutricion'
import { exportarDatos, importarDatos, leerCopia, resumirCopia } from './copia'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { actualizarEntrada, eliminarEntrada, restaurarEntrada } from './diario'
import { cocinarLote, listarLotes, lotesActivos, reabrirLote, registrarDeLote, terminarLote } from './lotes'
import { guardarReceta, ingredienteDe } from './recetas'

const bases: NutricionDB[] = []
const nueva = () => {
  const d = new NutricionDB(`lotes-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})
const t = ahoraISO()
const pollo: Alimento = { id: 'b-pollo', nombre: 'Pollo', nombreNormalizado: 'pollo', fuente: 'bedca', base: '100g', nutrientes: { kcal: 120, proteina: 22, grasa: 3, carbohidratosDisponibles: 0 }, completitud: 4, creadoEn: t, actualizadoEn: t }

async function conReceta(d: NutricionDB) {
  return guardarReceta({ nombre: 'Pollo al curry', ingredientes: [ingredienteDe(pollo, 1000)], pesoFinalG: 800, raciones: 4 }, undefined, d)
}

describe('Motor de lotes (RN-52)', () => {
  it('por 100 g según el peso de esa tanda', () => {
    expect(por100gLote({ ingredientes: [ingredienteDe(pollo, 1000)] }, 1500).kcal).toBeCloseTo(80, 6)
  })
  it('estado: activo, agotado, caducado a los 7 días, terminado', () => {
    const l = { fecha: '2026-12-01', pesoTotalG: 1500 }
    expect(estadoLote(l, 700, '2026-12-03')).toBe('activo')
    expect(estadoLote(l, 1500, '2026-12-03')).toBe('agotado')
    expect(estadoLote(l, 0, '2026-12-08')).toBe('caducado')
    expect(estadoLote({ ...l, terminadoEn: 'x' }, 0, '2026-12-02')).toBe('terminado')
    expect(diasDesde('2026-11-28', '2026-12-01')).toBe(3)
  })
})

describe('Lotes en la base', () => {
  it('lote de 1500 g; registrar 350 g dos veces → quedan 800 g', async () => {
    const d = nueva()
    const r = await conReceta(d)
    const l = await cocinarLote(r.id, 1500, '2026-12-01', d)
    expect(l.nutrientes100.kcal).toBeCloseTo(80, 6) // 1200 kcal / 1500 g
    await registrarDeLote(l.id, 350, { fecha: '2026-12-01', comidaId: 'comida' }, '2026-12-01', d)
    const e = await registrarDeLote(l.id, 350, { fecha: '2026-12-02', comidaId: 'cena' }, '2026-12-02', d)
    expect(e.nutrientes.kcal).toBeCloseTo(280, 6)
    const [estado] = await listarLotes('2026-12-02', d)
    expect(estado.restanteG).toBe(800)
    expect(estado.racionG).toBe(375)
  })

  it('lo que queda se recalcula al editar, borrar y deshacer una porción', async () => {
    const d = nueva()
    const r = await conReceta(d)
    const l = await cocinarLote(r.id, 1000, '2026-12-01', d)
    const e = await registrarDeLote(l.id, 300, { fecha: '2026-12-01', comidaId: 'comida' }, '2026-12-01', d)
    await actualizarEntrada(e.id, { cantidad: 400 }, d)
    expect((await listarLotes('2026-12-01', d))[0].restanteG).toBe(600)
    await eliminarEntrada(e.id, d)
    expect((await listarLotes('2026-12-01', d))[0].restanteG).toBe(1000)
    await restaurarEntrada(e.id, d)
    expect((await listarLotes('2026-12-01', d))[0].restanteG).toBe(600)
  })

  it('no deja registrar más de lo que queda; al agotarse deja de estar activo', async () => {
    const d = nueva()
    const r = await conReceta(d)
    const l = await cocinarLote(r.id, 500, '2026-12-01', d)
    await expect(registrarDeLote(l.id, 600, { fecha: '2026-12-01', comidaId: 'comida' }, '2026-12-01', d)).rejects.toThrow(/Solo quedan 500 g/)
    await registrarDeLote(l.id, 500, { fecha: '2026-12-01', comidaId: 'comida' }, '2026-12-01', d)
    expect(await lotesActivos('2026-12-01', d)).toHaveLength(0)
  })

  it('terminar y reabrir; caduca a los 7 días', async () => {
    const d = nueva()
    const r = await conReceta(d)
    const l = await cocinarLote(r.id, 1000, '2026-12-01', d)
    await terminarLote(l.id, d)
    expect(await lotesActivos('2026-12-01', d)).toHaveLength(0)
    await reabrirLote(l.id, d)
    expect(await lotesActivos('2026-12-07', d)).toHaveLength(1)
    expect(await lotesActivos('2026-12-08', d)).toHaveLength(0)
  })

  it('editar la receta después no cambia el lote ya cocinado', async () => {
    const d = nueva()
    const r = await conReceta(d)
    const l = await cocinarLote(r.id, 1000, '2026-12-01', d)
    await guardarReceta({ nombre: 'Pollo al curry', ingredientes: [ingredienteDe(pollo, 2000)], pesoFinalG: 800 }, r.id, d)
    expect((await listarLotes('2026-12-01', d))[0].nutrientes100).toEqual(escalar(l.nutrientes100, 100))
  })

  it('la copia de seguridad incluye los lotes', async () => {
    const d = nueva()
    const r = await conReceta(d)
    await cocinarLote(r.id, 1000, '2026-12-01', d)
    const { copia } = leerCopia(JSON.stringify(await exportarDatos(d)))
    expect(resumirCopia(copia!).lotes).toBe(1)
    const destino = nueva()
    await importarDatos(copia!, destino)
    expect(await listarLotes('2026-12-01', destino)).toHaveLength(1)
  })
})
