import 'fake-indexeddb/auto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { fechasPlan, leerMd, type PlanMd } from '../core/importarMd'
import { REPARTO_DEFECTO } from '../core/objetivos'
import { NutricionDB, type Alimento } from './db'
import { anadirEntrada, entradasDelDia } from './diario'
import { comidaDelArchivo, deshacerPlan, fechasConPlan, importarPlan, kcalBase, prepararPlan, problemasPlan } from './importarPlan'
import { guardarReceta } from './recetas'
import { propuestaValida } from './registroTexto'

// Una sola base para todo el archivo (el índice de búsqueda se guarda en memoria).
const d = new NutricionDB(`importar-plan-${Math.random()}`)
beforeAll(async () => {
  await d.open()
})
afterAll(async () => {
  await d.delete()
})
beforeEach(async () => {
  await d.entradas.clear()
  await d.ajustes.clear()
})

const planDe = (t: string): PlanMd => {
  const l = leerMd(t)
  if (l.doc?.tipo !== 'plan') throw new Error(l.error ?? 'no es plan')
  return l.doc.plan
}

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
// Nombres como los escribe un chat (7 días × 4 comidas).
const MENU: [string, [string, string][]][] = [
  ['Desayuno · 450 kcal · P 20 g · C 60 g · G 12 g', [['Copos de avena', '60 g'], ['Leche semidesnatada', '250 ml'], ['Plátano', '120 g']]],
  ['Comida · 650 kcal · P 45 g · C 70 g · G 18 g', [['Pechuga de pollo', '150 g'], ['Arroz blanco (crudo)', '70 g'], ['Aceite de oliva virgen extra', '10 g'], ['Tomate', '150 g']]],
  ['Merienda · 250 kcal · P 12 g · C 10 g · G 18 g', [['Yogur natural', '125 g'], ['Nueces', '20 g']]],
  ['Cena · 500 kcal · P 40 g · C 35 g · G 18 g', [['Merluza', '200 g'], ['Patata', '200 g'], ['Pan integral', '40 g'], ['Lechuga', '100 g']]],
]
const SEMANA = `---\ntipo: plan\nnombre: Semana de prueba\n---\n${DIAS.map((dia) => `# ${dia}\n${MENU.map(([c, as]) => `## ${c}\n${as.map(([n, q]) => `- ${n}: ${q}`).join('\n')}`).join('\n')}`).join('\n\n')}`

describe('Importar un plan (IMP-01)', () => {
  it('asigna las comidas del archivo a las tuyas', () => {
    const r = REPARTO_DEFECTO
    expect(comidaDelArchivo('Desayuno', r)).toBe('desayuno')
    expect(comidaDelArchivo('Almuerzo', r)).toBe('comida')
    expect(comidaDelArchivo('Comida (14:00)', r)).toBe('comida')
    expect(comidaDelArchivo('Cena - ligera', r)).toBe('cena')
    expect(comidaDelArchivo('Post-entreno', r)).toBeUndefined()
  })

  it('7 días × 4 comidas: ≥ 85 % se empareja solo; la segunda vez, el 100 % (equivalencias)', async () => {
    const t0 = performance.now()
    const p = await prepararPlan(planDe(SEMANA), 'Semana de prueba', d)
    const ms = performance.now() - t0
    const todos = p.dias.flatMap((x) => x.comidas.flatMap((c) => c.alimentos))
    expect(p.dias).toHaveLength(7)
    expect(p.dias.flatMap((x) => x.comidas)).toHaveLength(28)
    expect(todos).toHaveLength(7 * 13)
    expect(p.dias.every((x) => x.comidas.every((c) => c.comidaId))).toBe(true)
    const auto = todos.filter(propuestaValida).length / todos.length
    expect(auto).toBeGreaterThanOrEqual(0.85)
    console.info(`[plan] emparejado ${Math.round(auto * 100)} % en ${Math.round(ms)} ms`)

    // Lo que no encontró: se quita (como haría el usuario) y se importa; se recuerdan las equivalencias.
    for (const x of p.dias) for (const c of x.comidas) c.alimentos = c.alimentos.filter(propuestaValida)
    expect(problemasPlan(p)).toEqual([])
    const r = await importarPlan(p, '2026-12-07', 'anadir', d)
    expect(r.dias).toBe(7)
    expect(r.nuevas.length).toBe(todos.filter(propuestaValida).length)

    const p2 = await prepararPlan(planDe(SEMANA), undefined, d)
    const todos2 = p2.dias.flatMap((x) => x.comidas.flatMap((c) => c.alimentos))
    const elegidos = new Set(todos.filter(propuestaValida).map((x) => x.nombreArchivo))
    const repetidos = todos2.filter((x) => elegidos.has(x.nombreArchivo))
    expect(repetidos.every((x) => x.estado === 'recordado' || x.estado === 'exacto')).toBe(true)
    expect(repetidos.every(propuestaValida)).toBe(true)
  }, 30000)

  it('crea comidas planificadas en su día y comida, que no suman; se deshace entero', async () => {
    const p = await prepararPlan(planDe(`---\ntipo: plan\n---\n# Lunes\n## Desayuno · 300 kcal\n- Copos de avena: 60 g\n- Leche semidesnatada: 200 ml\n# Martes\n## Cena\n- Merluza: 200 g`), undefined, d)
    expect(problemasPlan(p)).toEqual([])
    const fechas = fechasPlan(p.dias, '2026-12-07')
    expect(fechas).toEqual(['2026-12-07', '2026-12-08'])
    const r = await importarPlan(p, '2026-12-07', 'anadir', d)
    const lunes = (await entradasDelDia('2026-12-07', d)).sort((a, b) => a.orden - b.orden)
    expect(lunes.map((e) => [e.comidaId, e.estado, e.cantidad, e.unidad, e.orden])).toEqual([
      ['desayuno', 'planificada', 60, 'g', 0],
      ['desayuno', 'planificada', 200, 'ml', 1],
    ])
    expect(lunes[0].origen).toBe('importado')
    expect((await entradasDelDia('2026-12-08', d))[0]).toMatchObject({ comidaId: 'cena', gramos: 200 })
    expect(await d.usos.count()).toBe(0)
    expect(kcalBase(p.dias[0].comidas[0].alimentos).kcal).toBeGreaterThan(200)
    await deshacerPlan(r, d)
    expect(await entradasDelDia('2026-12-07', d)).toEqual([])
    expect(await entradasDelDia('2026-12-08', d)).toEqual([])
  })

  it('sobre días con plan: sustituir quita solo lo planificado; deshacer lo devuelve', async () => {
    const avena = (await d.alimentos.where('nombreNormalizado').startsWith('avena').first()) as Alimento
    await anadirEntrada({ alimento: avena, cantidad: 40, unidad: 'g', comidaId: 'desayuno', fecha: '2026-12-07', origen: 'plan', plan: true }, d)
    await anadirEntrada({ alimento: avena, cantidad: 30, unidad: 'g', comidaId: 'desayuno', fecha: '2026-12-07', origen: 'busqueda' }, d)
    const p = await prepararPlan(planDe(`---\ntipo: plan\ninicio: 2026-12-07\n---\n## Cena\n- Merluza: 200 g`), undefined, d)
    expect(p.inicio).toBe('2026-12-07')
    expect(await fechasConPlan(['2026-12-07', '2026-12-08'], d)).toEqual(['2026-12-07'])
    const r = await importarPlan(p, '2026-12-07', 'sustituir', d)
    expect(r.borradas).toHaveLength(1)
    let es = await entradasDelDia('2026-12-07', d)
    expect(es.map((e) => [e.estado, e.cantidad]).sort()).toEqual([
      ['comida', 30],
      ['planificada', 200],
    ])
    await deshacerPlan(r, d)
    es = await entradasDelDia('2026-12-07', d)
    expect(es.map((e) => [e.estado, e.cantidad]).sort()).toEqual([
      ['comida', 30],
      ['planificada', 40],
    ])
  })

  it('«Receta: X: 1 ración» usa los gramos de una ración de tu receta', async () => {
    const lentejas = (await d.alimentos.where('nombreNormalizado').startsWith('lenteja').first()) as Alimento
    const { ingredienteDe } = await import('./recetas')
    await guardarReceta({ nombre: 'Lentejas de la abuela', ingredientes: [ingredienteDe(lentejas, 600, 'g')], pesoFinalG: 1800, raciones: 6 }, undefined, d)
    const p = await prepararPlan(planDe(`---\ntipo: plan\n---\n## Comida\n- Receta: Lentejas de la abuela: 1 ración`), undefined, d)
    const [a] = p.dias[0].comidas[0].alimentos
    expect(a.alimento?.nombre).toBe('Lentejas de la abuela')
    expect(a.cantidad).toBe(300)
  })

  it('comida sin asignar o alimento sin completar → no deja importar', async () => {
    const p = await prepararPlan(planDe(`---\ntipo: plan\n---\n## Post-entreno\n- Plátano: 120 g\n## Cena\n- Xyzzy inventado: 100 g`), undefined, d)
    expect(problemasPlan(p)).toHaveLength(2)
    await expect(importarPlan(p, '2026-12-07', 'anadir', d)).rejects.toThrow()
  })
})
