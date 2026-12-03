import 'fake-indexeddb/auto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { criterioDe, estadoCoccion, excluido, redondearSustituto } from '../core/sustitucion'
import { cargarBaseAlimentos } from './alimentos'
import { guardarPreferenciasChat } from './chat'
import { NutricionDB, type Alimento } from './db'
import { anadirEntrada } from './diario'
import { guardarReceta, ingredienteDe } from './recetas'
import { deshacerSustitucion, sustitucionesDeEntrada, sustituirEntrada } from './sustitucion'

const d = new NutricionDB(`sustitucion-${Math.random()}`)
beforeAll(async () => {
  await d.open()
  await cargarBaseAlimentos(d)
}, 30000)
afterAll(async () => {
  await d.delete()
})
beforeEach(async () => {
  await d.entradas.clear()
  await d.usos.clear()
  await d.ajustes.where('clave').equals('chat.preferencias').delete()
})

const exacto = async (nombre: string) => (await d.alimentos.where('nombreNormalizado').equals(nombre).first()) as Alimento
const primero = async (prefijo: string) => (await d.alimentos.where('nombreNormalizado').startsWith(prefijo).first()) as Alimento
const planificar = (a: Alimento, cantidad: number, plan = true) => anadirEntrada({ alimento: a, cantidad, unidad: 'g', comidaId: 'comida', fecha: '2027-05-03', origen: 'plan', plan }, d)

describe('Reglas', () => {
  it('criterio, estado de cocción, exclusiones y redondeo', () => {
    expect(criterioDe({ kcal: 110, proteina: 23, grasa: 1.5, carbohidratosDisponibles: 0 })).toBe('proteina')
    expect(criterioDe({ kcal: 350, proteina: 7, grasa: 1, carbohidratosDisponibles: 77 })).toBe('carbohidratos')
    expect(criterioDe({ kcal: 884, proteina: 0, grasa: 100, carbohidratosDisponibles: 0 })).toBe('kcal')
    expect(estadoCoccion('Pollo, pechuga, plancha')).toBe('cocinado')
    expect(estadoCoccion('Merluza, congelada, cruda')).toBe('crudo')
    expect(estadoCoccion('Arroz')).toBeUndefined()
    expect(excluido('Cerdo, lomo', 'Cárnicos y derivados', ['cerdo'])).toBe(true)
    expect(excluido('Pollo, muslo', 'Cárnicos y derivados', ['cerdo'])).toBe(false)
    expect(excluido('Leche entera', 'Lácteos y derivados', ['lácteos'])).toBe(true)
    expect([redondearSustituto(7.4), redondearSustituto(167), redondearSustituto(0.2)]).toEqual([7, 165, 1])
  })
})

describe('Alternativas', () => {
  it('150 g de pechuga → 3–5 alternativas proteicas con la misma proteína (±10 %)', async () => {
    const pechuga = await primero('pollo pechuga')
    const e = await planificar(pechuga, 150)
    const r = await sustitucionesDeEntrada(e.id, d)
    expect(r.criterio).toBe('proteina')
    expect(r.alternativas.length).toBeGreaterThanOrEqual(3)
    expect(r.alternativas.length).toBeLessThanOrEqual(5)
    for (const a of r.alternativas) {
      expect(a.alimentoId).not.toBe(pechuga.id)
      expect(Math.abs(a.nutrientes.proteina - e.nutrientes.proteina) / e.nutrientes.proteina).toBeLessThanOrEqual(0.1)
      expect(criterioDe((await d.alimentos.get(a.alimentoId))!.nutrientes)).toBe('proteina')
    }
  })

  it('lo que no tomas nunca sale; lo que sueles tomar sube', async () => {
    const pechuga = await primero('pollo pechuga')
    const sinFiltro = await sustitucionesDeEntrada((await planificar(pechuga, 150)).id, d)
    const primeraPalabra = sinFiltro.alternativas[0].nombre.split(/[ ,]/)[0]
    await guardarPreferenciasChat({ excluidos: [primeraPalabra] }, d)
    const r = await sustitucionesDeEntrada((await planificar(pechuga, 150)).id, d)
    expect(r.excluidos).toEqual([primeraPalabra])
    expect(r.alternativas.length).toBeGreaterThanOrEqual(3)
    expect(r.alternativas.some((a) => excluido(a.nombre, undefined, [primeraPalabra]))).toBe(false)

    // Comer merluza unas veces la sube a la lista (con «lo sueles tomar»).
    await d.ajustes.where('clave').equals('chat.preferencias').delete()
    const merluza = await exacto('merluza congelada cruda')
    for (let i = 0; i < 6; i++) await planificar(merluza, 100, false)
    const conHabito = await sustitucionesDeEntrada((await planificar(pechuga, 150)).id, d)
    expect(conHabito.alternativas.find((a) => a.alimentoId === merluza.id)?.habitual).toBe(true)
  })

  it('farináceo: el arroz se iguala por hidratos; la receta, por otra receta y kcal', async () => {
    const arroz = await exacto('arroz')
    const r = await sustitucionesDeEntrada((await planificar(arroz, 80)).id, d)
    expect(r.criterio).toBe('carbohidratos')
    expect(r.alternativas.length).toBeGreaterThanOrEqual(3)
    for (const a of r.alternativas) expect(Math.abs(a.nutrientes.carbohidratosDisponibles - r.objetivo) / r.objetivo).toBeLessThanOrEqual(0.1)

    const ing = async (p: string, g: number) => ingredienteDe(await primero(p), g, 'g')
    await guardarReceta({ nombre: 'Tortilla', raciones: 1, ingredientes: [await ing('huevo de gallina fresco', 120), await ing('aceite de oliva', 5)] }, undefined, d)
    await guardarReceta({ nombre: 'Revuelto', raciones: 1, ingredientes: [await ing('huevo de gallina fresco', 100), await ing('aceite de oliva', 10)] }, undefined, d)
    const tortilla = (await d.alimentos.where('fuente').equals('receta').toArray()).find((a) => a.nombre === 'Tortilla')!
    const e = await anadirEntrada({ alimento: tortilla, cantidad: 125, unidad: 'g', comidaId: 'cena', fecha: '2027-05-03', origen: 'plan', plan: true }, d)
    const rr = await sustitucionesDeEntrada(e.id, d)
    expect(rr.criterio).toBe('kcal')
    expect(rr.alternativas.map((a) => a.nombre)).toEqual(['Revuelto'])
    expect(Math.abs(rr.alternativas[0].nutrientes.kcal - e.nutrientes.kcal) / e.nutrientes.kcal).toBeLessThanOrEqual(0.1)
  })

  it('cambiar lo planificado (con deshacer); lo ya comido no se toca', async () => {
    const pechuga = await primero('pollo pechuga')
    const e = await planificar(pechuga, 150)
    const [alt] = (await sustitucionesDeEntrada(e.id, d)).alternativas
    const previa = await sustituirEntrada(e.id, alt.alimentoId, alt.cantidad, d)
    const cambiada = (await d.entradas.get(e.id))!
    expect(cambiada).toMatchObject({ alimentoId: alt.alimentoId, nombre: alt.nombre, cantidad: alt.cantidad, estado: 'planificada', comidaId: 'comida', fecha: '2027-05-03', orden: e.orden })
    expect(cambiada.nutrientes.proteina).toBeCloseTo(alt.nutrientes.proteina, 6)
    await deshacerSustitucion(previa, d)
    expect(await d.entradas.get(e.id)).toEqual(e)

    const comida = await planificar(pechuga, 150, false)
    await expect(sustituirEntrada(comida.id, alt.alimentoId, alt.cantidad, d)).rejects.toThrow(/no se cambia/)
    expect(await d.entradas.get(comida.id)).toEqual(comida)
    // Pero sí propone alternativas para la próxima vez.
    expect((await sustitucionesDeEntrada(comida.id, d)).alternativas.length).toBeGreaterThanOrEqual(3)
  })
})
