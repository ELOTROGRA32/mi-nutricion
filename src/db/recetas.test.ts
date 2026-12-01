import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Perfil } from '../core/plan'
import { buscarAlimentos } from './alimentos'
import { exportarDatos, importarDatos, leerCopia, resumirCopia } from './copia'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { anadirEntrada, entradasDelDia } from './diario'
import { guardarObjetivoManual, guardarPerfil } from './perfil'
import { cambiarCantidad, desglosarEntrada, deshacerDesglose, duplicarReceta, eliminarReceta, guardarReceta, ingredienteDe, listarRecetas, recetaDeAlimento, restaurarReceta } from './recetas'
import { restanteComida } from './restante'

const bases: NutricionDB[] = []
const nueva = () => {
  const d = new NutricionDB(`recetas-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})
const t = ahoraISO()
const alimento = (id: string, nombre: string, n: Alimento['nutrientes'], base: '100g' | '100ml' = '100g'): Alimento => ({ id, nombre, nombreNormalizado: nombre.toLowerCase(), fuente: 'bedca', base, nutrientes: n, completitud: 4, creadoEn: t, actualizadoEn: t })
const lentejas = alimento('b-lentejas', 'Lentejas', { kcal: 336, proteina: 23.8, grasa: 1.7, carbohidratosDisponibles: 48.8, fibra: 11 })
const aceite = alimento('b-aceite', 'Aceite de oliva', { kcal: 899, proteina: 0, grasa: 99.9, carbohidratosDisponibles: 0 })

describe('Recetas en la base', () => {
  it('guardar crea el alimento derivado con los nutrientes por 100 g y aparece en el buscador', async () => {
    const d = nueva()
    await d.alimentos.bulkPut([lentejas, aceite])
    const r = await guardarReceta({ nombre: 'Lentejas guisadas', ingredientes: [ingredienteDe(lentejas, 300), ingredienteDe(aceite, 20)], pesoFinalG: 1200, raciones: 4 }, undefined, d)
    const a = await d.alimentos.get(r.alimentoId)
    expect(a?.fuente).toBe('receta')
    expect(a?.nutrientes.kcal).toBeCloseTo((336 * 3 + 899 * 0.2) / 12, 6)
    expect((await buscarAlimentos('lentejas guisadas', 5, d))[0].item.id).toBe(r.alimentoId)
    expect((await recetaDeAlimento(r.alimentoId, d))?.nombre).toBe('Lentejas guisadas')
  })

  it('editar no cambia lo ya registrado; eliminar la oculta y restaurar la devuelve', async () => {
    const d = nueva()
    await d.alimentos.bulkPut([lentejas, aceite])
    const r = await guardarReceta({ nombre: 'Lentejas', ingredientes: [ingredienteDe(lentejas, 300)], pesoFinalG: 900 }, undefined, d)
    const e = await anadirEntrada({ alimento: (await d.alimentos.get(r.alimentoId))!, cantidad: 300, unidad: 'g', comidaId: 'comida', fecha: '2026-12-01', origen: 'receta' }, d)
    await guardarReceta({ nombre: 'Lentejas', ingredientes: [ingredienteDe(lentejas, 300), ingredienteDe(aceite, 30)], pesoFinalG: 900 }, r.id, d)
    expect((await d.entradas.get(e.id))?.nutrientes.kcal).toBeCloseTo(336, 6)
    await eliminarReceta(r.id, d)
    expect(await listarRecetas(d)).toHaveLength(0)
    expect((await buscarAlimentos('lentejas', 5, d)).map((x) => x.item.id)).not.toContain(r.alimentoId)
    await restaurarReceta(r.id, d)
    expect(await listarRecetas(d)).toHaveLength(1)
  })

  it('valida nombre e ingredientes; duplicar', async () => {
    const d = nueva()
    await expect(guardarReceta({ nombre: ' ', ingredientes: [] }, undefined, d)).rejects.toThrow()
    const r = await guardarReceta({ nombre: 'Aliño', ingredientes: [ingredienteDe(aceite, 10)] }, undefined, d)
    const c = await duplicarReceta(r.id, d)
    expect(c.nombre).toBe('Aliño (copia)')
    expect(c.alimentoId).not.toBe(r.alimentoId)
  })

  it('cambiar la cantidad de un ingrediente escala su copia', () => {
    const i = cambiarCantidad(ingredienteDe(lentejas, 100), 250)
    expect(i.gramos).toBe(250)
    expect(i.nutrientes.kcal).toBeCloseTo(840, 6)
  })

  it('desglosar sustituye la entrada por los ingredientes con los mismos totales, y se puede deshacer', async () => {
    const d = nueva()
    await d.alimentos.bulkPut([lentejas, aceite])
    const r = await guardarReceta({ nombre: 'Lentejas', ingredientes: [ingredienteDe(lentejas, 300), ingredienteDe(aceite, 20)], pesoFinalG: 1200 }, undefined, d)
    const e = await anadirEntrada({ alimento: (await d.alimentos.get(r.alimentoId))!, cantidad: 400, unidad: 'g', comidaId: 'comida', fecha: '2026-12-01', origen: 'receta' }, d)
    const nuevas = await desglosarEntrada(e.id, d)
    const dia = await entradasDelDia('2026-12-01', d)
    expect(dia.map((x) => x.nombre).sort()).toEqual(['Aceite de oliva', 'Lentejas'])
    expect(dia.reduce((s, x) => s + x.nutrientes.kcal, 0)).toBeCloseTo(e.nutrientes.kcal, 6)
    expect(dia.find((x) => x.nombre === 'Lentejas')?.gramos).toBeCloseTo(100, 6)
    await deshacerDesglose(e.id, nuevas, d)
    expect((await entradasDelDia('2026-12-01', d)).map((x) => x.id)).toEqual([e.id])
  })

  it('la copia de seguridad incluye las recetas y su alimento', async () => {
    const d = nueva()
    const r = await guardarReceta({ nombre: 'Aliño', ingredientes: [ingredienteDe(aceite, 10)] }, undefined, d)
    const { copia } = leerCopia(JSON.stringify(await exportarDatos(d)))
    expect(resumirCopia(copia!).recetas).toBe(1)
    const destino = nueva()
    await importarDatos(copia!, destino)
    expect(await listarRecetas(destino)).toHaveLength(1)
    expect(await destino.alimentos.get(r.alimentoId)).toBeDefined()
  })

  it('restante de la comida (para los gramos sugeridos)', async () => {
    const d = nueva()
    const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'mantener', ritmoPctSemana: 0, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }
    await guardarPerfil(perfil, new Date('2026-11-01T12:00:00'), d)
    await guardarObjetivoManual({ kcal: 2000, proteina: 150, grasa: 60, carbohidratos: 215 }, new Date('2026-11-01T12:00:00'), d)
    await d.ajustes.put({ clave: 'reasignacion', valor: { activa: false, modo: 'proporcional' } })
    const r = await restanteComida('2026-12-05', 'comida', new Date('2026-12-01T10:00:00'), d)
    expect(r?.kcal).toBeCloseTo(700, 6) // 35 % de 2000, día futuro sin registros
  })
})
