import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Perfil } from '../core/plan'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { borrarTodosLosDatos, exportarDatos, importarDatos, leerCopia, resumirCopia } from './copia'
import { anadirEntrada, entradasDelDia } from './diario'
import { alternarFavorito } from './habitual'
import { registrarPeso } from './peso'
import { comidaTieneEntradas, guardarPerfil, guardarReparto, leerPerfil, leerReparto } from './perfil'

const bases: NutricionDB[] = []
const nueva = () => {
  const d = new NutricionDB(`copia-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})
const t = ahoraISO()
const propio: Alimento = { id: 'propio-1', nombre: 'Bebida de almendras X', nombreNormalizado: 'bebida de almendras x', fuente: 'propio', base: '100ml', nutrientes: { kcal: 24, proteina: 0.5, grasa: 1.1, carbohidratosDisponibles: 3 }, completitud: 4, creadoEn: t, actualizadoEn: t }
const bedca: Alimento = { ...propio, id: 'bedca-1', nombre: 'Arroz', nombreNormalizado: 'arroz', fuente: 'bedca', base: '100g' }
const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'perder', ritmoPctSemana: 0.5, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }

async function conDatos() {
  const d = nueva()
  await d.alimentos.bulkPut([propio, bedca])
  await guardarPerfil(perfil, new Date('2026-11-01T12:00:00'), d)
  await anadirEntrada({ alimento: propio, cantidad: 250, unidad: 'ml', comidaId: 'desayuno', fecha: '2026-11-30', origen: 'busqueda' }, d)
  await anadirEntrada({ alimento: bedca, cantidad: 70, unidad: 'g', comidaId: 'comida', fecha: '2026-11-30', origen: 'busqueda' }, d)
  await registrarPeso('2026-11-30', 79.4, d)
  await alternarFavorito(propio, 250, 'ml', d)
  return d
}

describe('Copia de seguridad', () => {
  it('exportar → restaurar en un móvil vacío', async () => {
    const origen = await conDatos()
    const copia = await exportarDatos(origen)
    expect(copia.tablas.alimentos).toHaveLength(1) // BEDCA no se exporta
    const texto = JSON.stringify(copia)
    const { copia: leida, error } = leerCopia(texto)
    expect(error).toBeUndefined()
    expect(resumirCopia(leida!)).toMatchObject({ entradas: 2, dias: 1, pesos: 1, alimentos: 1, favoritos: 1 })

    const destino = nueva()
    await importarDatos(leida!, destino)
    expect(await entradasDelDia('2026-11-30', destino)).toHaveLength(2)
    expect((await leerPerfil(destino))?.pesoKg).toBe(80)
    expect(await destino.usos.count()).toBe(2)
  })

  it('fusionar no borra lo del móvil, no duplica y se queda con lo más reciente', async () => {
    const d = await conDatos()
    const copia = await exportarDatos(d)
    // Después de la copia: un alimento nuevo en el móvil y una edición más reciente.
    await anadirEntrada({ alimento: bedca, cantidad: 90, unidad: 'g', comidaId: 'cena', fecha: '2026-11-30', origen: 'busqueda' }, d)
    const [e] = (await entradasDelDia('2026-11-30', d)).filter((x) => x.comidaId === 'comida')
    await d.entradas.update(e.id, { cantidad: 100, gramos: 100, actualizadoEn: new Date(Date.now() + 1000).toISOString() })
    await importarDatos(copia, d)
    const hoy = await entradasDelDia('2026-11-30', d)
    expect(hoy).toHaveLength(3)
    expect(hoy.find((x) => x.id === e.id)!.gramos).toBe(100)
    expect(await d.usos.count()).toBe(3)
  })

  it('rechaza archivos que no son copias', () => {
    expect(leerCopia('hola').error).toBeDefined()
    expect(leerCopia('{"app":"otra"}').error).toBeDefined()
    expect(leerCopia(JSON.stringify({ app: 'mi-nutricion', esquema: 99, tablas: {} })).error).toMatch(/más nueva/)
  })

  it('borrar todo conserva la base BEDCA', async () => {
    const d = await conDatos()
    await borrarTodosLosDatos(d)
    expect(await d.entradas.count()).toBe(0)
    expect(await leerPerfil(d)).toBeUndefined()
    expect(await d.alimentos.get('bedca-1')).toBeDefined()
    expect(await d.alimentos.get('propio-1')).toBeUndefined()
  })
})

describe('Comidas personalizadas', () => {
  it('guardar nombres, orden y %', async () => {
    const d = await conDatos()
    const r = await leerReparto(d)
    await guardarReparto([{ ...r[3], nombre: 'Cena ligera' }, r[0], r[1], r[2]], d)
    expect((await leerReparto(d)).map((c) => c.nombre)).toEqual(['Cena ligera', 'Desayuno', 'Comida', 'Merienda'])
    await expect(guardarReparto([{ id: 'x', nombre: 'X', porcentaje: 90 }], d)).rejects.toThrow()
    expect(await comidaTieneEntradas('desayuno', d)).toBe(true)
    expect(await comidaTieneEntradas('merienda', d)).toBe(false)
  })
})
