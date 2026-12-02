import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { anadirEntrada, entradasDelDia } from './diario'
import { registrarSesion } from './entreno'
import { csvDiario, csvEntrenos, csvPeso } from './exportarCsv'
import { guardarPreferencias, leerPreferencias, PREFERENCIAS_DEFECTO } from './preferencias'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`csv-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})
const t = ahoraISO()
const pan: Alimento = {
  id: 'pan',
  nombre: 'Pan; integral',
  nombreNormalizado: 'pan integral',
  fuente: 'propio',
  base: '100g',
  nutrientes: { kcal: 250, proteina: 9, grasa: 3, carbohidratosDisponibles: 41, fibra: 7 },
  completitud: 4,
  creadoEn: t,
  actualizadoEn: t,
}

describe('Exportar a CSV (CONF-03)', () => {
  it('diario: una fila por alimento con totales y netos, sin lo borrado; no cambia los datos', async () => {
    const d = nuevaDB()
    await anadirEntrada({ alimento: pan, cantidad: 50, unidad: 'g', comidaId: 'desayuno', fecha: '2026-11-30', origen: 'busqueda' }, d)
    const b = await anadirEntrada({ alimento: pan, cantidad: 100, unidad: 'g', comidaId: 'cena', fecha: '2026-11-30', origen: 'busqueda' }, d)
    await d.entradas.update(b.id, { borradoEn: t })
    const antes = await entradasDelDia('2026-11-30', d)
    const { texto, filas } = await csvDiario(d)
    expect(filas).toBe(1)
    const lineas = texto.replace('﻿', '').trim().split('\r\n')
    expect(lineas[0]).toBe('fecha;comida;alimento;cantidad;unidad;kcal;proteina_g;carbohidratos_g;carbohidratos_netos_g;fibra_g;grasa_g')
    expect(lineas[1]).toBe('2026-11-30;Desayuno;"Pan; integral";50;g;125;4,5;24;20,5;3,5;1,5')
    expect(await entradasDelDia('2026-11-30', d)).toEqual(antes)
  })

  it('peso y entrenos', async () => {
    const d = nuevaDB()
    await d.pesos.add({ id: 'p1', fecha: '2026-11-29', kg: 80.25, grasaPct: 18, creadoEn: t, actualizadoEn: t })
    await registrarSesion({ fecha: '2026-11-29', actividad: 'correr', minutos: 30, kcalManual: 300 }, d)
    expect((await csvPeso(d)).texto).toContain('2026-11-29;80,25;18;')
    const e = await csvEntrenos(d)
    expect(e.filas).toBe(1)
    expect(e.texto).toContain('2026-11-29;Correr;30;;300;sí;')
  })
})

describe('Preferencias (CONF-02)', () => {
  it('valores por defecto y se guardan sin perder las demás', async () => {
    const d = nuevaDB()
    expect(await leerPreferencias(d)).toEqual(PREFERENCIAS_DEFECTO)
    await guardarPreferencias({ verFibra: true }, d)
    await guardarPreferencias({ tema: 'claro' }, d)
    expect(await leerPreferencias(d)).toEqual({ tema: 'claro', verFibra: true, verNetos: false })
  })
})
