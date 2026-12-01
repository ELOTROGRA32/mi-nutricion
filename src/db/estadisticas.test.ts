import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { rachas } from '../core/estadisticas'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import { anadirEntrada, eliminarEntrada } from './diario'
import { datosPeriodo, diasParaRachas } from './estadisticas'
import { guardarObjetivoManual } from './perfil'

const bases: NutricionDB[] = []
const nueva = () => {
  const d = new NutricionDB(`estad-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})
const t = ahoraISO()
const arroz: Alimento = { id: 'b-arroz', nombre: 'Arroz', nombreNormalizado: 'arroz', fuente: 'bedca', base: '100g', nutrientes: { kcal: 350, proteina: 7, grasa: 1, carbohidratosDisponibles: 77, fibra: 2 }, completitud: 5, creadoEn: t, actualizadoEn: t }

describe('Datos de estadísticas en la base', () => {
  it('totales, fibra, objetivo y top del periodo', async () => {
    const d = nueva()
    await guardarObjetivoManual({ kcal: 2000, proteina: 150, grasa: 70, carbohidratos: 200 }, new Date('2026-12-01T12:00:00'), d)
    await anadirEntrada({ alimento: arroz, cantidad: 200, unidad: 'g', comidaId: 'comida', fecha: '2026-12-02', origen: 'busqueda' }, d)
    const p = await datosPeriodo('2026-12-01', '2026-12-03', d)
    expect(p.dias.map((x) => x.hay)).toEqual([false, true, false])
    expect(p.dias[1]).toMatchObject({ kcal: 700, fibra: 4, objetivo: { kcal: 2000 } })
    expect(p.entradas).toHaveLength(1)
  })

  it('borrar la única entrada del día resta el día de la racha', async () => {
    const d = nueva()
    for (const f of ['2026-12-01', '2026-12-02']) await anadirEntrada({ alimento: arroz, cantidad: 100, unidad: 'g', comidaId: 'comida', fecha: f, origen: 'busqueda' }, d)
    const e = await anadirEntrada({ alimento: arroz, cantidad: 100, unidad: 'g', comidaId: 'comida', fecha: '2026-12-03', origen: 'busqueda' }, d)
    expect(rachas(await diasParaRachas('2026-12-03', d), '2026-12-03').registro.actual).toBe(3)
    await eliminarEntrada(e.id, d)
    expect(rachas(await diasParaRachas('2026-12-03', d), '2026-12-03').registro.actual).toBe(2)
  })
})
