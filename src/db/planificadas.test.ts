import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { resumirDia } from '../core/dia'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { anadirEntrada, anadirManual, copiarEntradas, entradasDelDia, kcalPorDia, restaurarEntradas, totalesPorDia } from './diario'
import { anadirHabitual, anadirSugerencia, guardarComidaHabitual } from './habitual'
import { copiarAlPlan, copiarPlan, desmarcarComidas, idsPlanificadas, marcarComidas, planPorDia, vaciarPlan } from './planificadas'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`plan-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})

const t = ahoraISO()
const alimento = (id: string, kcal: number, proteina = 10): Alimento => ({
  id,
  nombre: id,
  nombreNormalizado: id,
  fuente: 'bedca',
  base: '100g',
  nutrientes: { kcal, proteina, grasa: 5, carbohidratosDisponibles: 20 },
  completitud: 5,
  creadoEn: t,
  actualizadoEn: t,
})
const avena = alimento('avena', 370)
const pollo = alimento('pollo', 110, 23)
const D1 = '2026-12-03'
const D2 = '2026-12-04'

const planificar = (d: NutricionDB, a: Alimento, fecha: string, comidaId: string, g = 100) =>
  anadirEntrada({ alimento: a, cantidad: g, unidad: 'g', comidaId, fecha, origen: 'plan', plan: true }, d)

describe('Comidas planificadas (fase 3, entrega 1)', () => {
  it('lo planificado no suma ni cuenta como uso', async () => {
    const d = nuevaDB()
    await planificar(d, avena, D1, 'desayuno', 50)
    await anadirEntrada({ alimento: pollo, cantidad: 100, unidad: 'g', comidaId: 'comida', fecha: D1, origen: 'busqueda' }, d)
    expect((await kcalPorDia(D1, D1, d))[D1].kcal).toBe(110)
    expect((await totalesPorDia(D1, D1, d))[D1].kcal).toBe(110)
    expect(await d.usos.count()).toBe(1)
    expect((await planPorDia(D1, D1, d))[D1]).toEqual({ kcal: 185, n: 1 })
  })

  it('el resumen del día separa lo planificado de lo comido', async () => {
    const d = nuevaDB()
    await planificar(d, avena, D1, 'desayuno', 50)
    const r = resumirDia({
      entradas: await entradasDelDia(D1, d),
      objetivo: { kcal: 2000, proteina: 150, grasa: 60, carbohidratos: 200 },
      reparto: [{ id: 'desayuno', nombre: 'Desayuno', porcentaje: 100 }],
      reasignacion: { activa: false, modo: 'proporcional' },
      dia: 'futuro',
      minutosAhora: 0,
    })
    expect(r.consumido.kcal).toBe(0)
    expect(r.planificado.kcal).toBe(185)
    expect(r.comidas[0].numPlanificadas).toBe(1)
    expect(r.comidas[0].entradas).toHaveLength(1)
  })

  it('✓ pasa a comido con su uso, y se deshace', async () => {
    const d = nuevaDB()
    const a = await planificar(d, avena, D1, 'desayuno', 50)
    const b = await planificar(d, pollo, D1, 'desayuno', 150)
    const m = await marcarComidas([a.id, b.id], d)
    expect(m.ids).toEqual([a.id, b.id])
    expect((await kcalPorDia(D1, D1, d))[D1].kcal).toBeCloseTo(185 + 165)
    expect(await d.usos.count()).toBe(2)
    // Marcar otra vez no duplica nada.
    expect((await marcarComidas([a.id], d)).ids).toEqual([])
    await desmarcarComidas(m, d)
    expect(await kcalPorDia(D1, D1, d)).toEqual({})
    expect(await d.usos.count()).toBe(0)
    expect(await idsPlanificadas(D1, undefined, d)).toEqual([a.id, b.id])
  })

  it('favoritos, comidas habituales y registro rápido se pueden añadir al plan', async () => {
    const d = nuevaDB()
    await d.alimentos.bulkAdd([avena, pollo])
    const destino = { fecha: D1, comidaId: 'cena', plan: true }
    await anadirSugerencia({ alimento: pollo, cantidad: 150, unidad: 'g' }, destino, 'favorito', d)
    await anadirManual({ nombre: 'Postre', kcal: 200 }, destino, d)
    await anadirEntrada({ alimento: avena, cantidad: 60, unidad: 'g', comidaId: 'desayuno', fecha: D2, origen: 'busqueda' }, d)
    const h = await guardarComidaHabitual('Mi desayuno', D2, 'desayuno', d)
    await anadirHabitual(h.id, destino, d)
    const es = await entradasDelDia(D1, d)
    expect(es.map((e) => e.estado)).toEqual(['planificada', 'planificada', 'planificada'])
    expect(await d.usos.count()).toBe(1) // solo el de la avena comida el D2
  })

  it('copiar al plan: de lo comido a lo planificado de otro día, en orden', async () => {
    const d = nuevaDB()
    const a = await anadirEntrada({ alimento: avena, cantidad: 50, unidad: 'g', comidaId: 'desayuno', fecha: D1, origen: 'busqueda' }, d)
    const b = await anadirEntrada({ alimento: pollo, cantidad: 100, unidad: 'g', comidaId: 'desayuno', fecha: D1, origen: 'busqueda' }, d)
    const nuevas = await copiarAlPlan([b.id, a.id], { fecha: D2, comidaId: 'cena' }, d)
    const es = (await entradasDelDia(D2, d)).sort((x, y) => x.orden - y.orden)
    expect(es.map((e) => [e.nombre, e.estado, e.comidaId])).toEqual([
      ['avena', 'planificada', 'cena'],
      ['pollo', 'planificada', 'cena'],
    ])
    expect(nuevas).toHaveLength(2)
    // El original sigue comido.
    expect((await kcalPorDia(D1, D1, d))[D1].kcal).toBeCloseTo(185 + 110)
  })

  it('copiar un plan a otro día: añadir o sustituir sin tocar lo comido; deshacer', async () => {
    const d = nuevaDB()
    await planificar(d, avena, D1, 'desayuno', 50)
    await planificar(d, pollo, D2, 'cena', 100)
    await anadirEntrada({ alimento: pollo, cantidad: 200, unidad: 'g', comidaId: 'comida', fecha: D2, origen: 'busqueda' }, d)
    const r = await copiarPlan(D1, D2, 'sustituir', d)
    expect(r.nuevas).toHaveLength(1)
    expect(r.borradas).toHaveLength(1)
    const es = await entradasDelDia(D2, d)
    expect(es.filter((e) => e.estado === 'planificada').map((e) => e.nombre)).toEqual(['avena'])
    expect(es.filter((e) => e.estado === 'comida')).toHaveLength(1)
    await restaurarEntradas(r.borradas, d)
    expect(await idsPlanificadas(D2, undefined, d)).toHaveLength(2)
    expect((await copiarPlan(D1, D2, 'anadir', d)).borradas).toEqual([])
    expect(await idsPlanificadas(D2, undefined, d)).toHaveLength(3)
  })

  it('vaciar el plan de un día o de una comida, con deshacer', async () => {
    const d = nuevaDB()
    await planificar(d, avena, D1, 'desayuno')
    await planificar(d, pollo, D1, 'cena')
    await anadirEntrada({ alimento: pollo, cantidad: 200, unidad: 'g', comidaId: 'cena', fecha: D1, origen: 'busqueda' }, d)
    expect(await vaciarPlan(D1, 'cena', d)).toHaveLength(1)
    expect(await idsPlanificadas(D1, undefined, d)).toHaveLength(1)
    const ids = await vaciarPlan(D1, undefined, d)
    expect(await idsPlanificadas(D1, undefined, d)).toEqual([])
    expect((await kcalPorDia(D1, D1, d))[D1].kcal).toBe(220)
    await restaurarEntradas(ids, d)
    expect(await idsPlanificadas(D1, undefined, d)).toHaveLength(1)
  })

  it('duplicar o copiar una entrada planificada la mantiene planificada', async () => {
    const d = nuevaDB()
    const a = await planificar(d, avena, D1, 'desayuno')
    await copiarEntradas([a.id], { fecha: D2, comidaId: 'desayuno' }, 'copia', d)
    expect((await entradasDelDia(D2, d))[0].estado).toBe('planificada')
  })
})
