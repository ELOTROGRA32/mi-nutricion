import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { ahoraISO, NutricionDB, type Alimento } from './db'
import {
  anadirEntrada,
  anadirManual,
  copiarDiaAlPortapapeles,
  devolverEntradas,
  duplicarEntrada,
  eliminarEntradas,
  entradasDelDia,
  idsDe,
  kcalManual,
  leerPortapapeles,
  moverEntradas,
  pegarDia,
  repetirComidaDeAyer,
  restaurarEntradas,
} from './diario'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`edicion-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})

const t = ahoraISO()
const avena: Alimento = {
  id: 'avena',
  nombre: 'Avena',
  nombreNormalizado: 'avena',
  fuente: 'bedca',
  base: '100g',
  nutrientes: { kcal: 370, proteina: 13, grasa: 7, carbohidratosDisponibles: 60, fibra: 10 },
  completitud: 5,
  creadoEn: t,
  actualizadoEn: t,
}
const anadir = (d: NutricionDB, fecha: string, comidaId: string, g = 50) =>
  anadirEntrada({ alimento: avena, cantidad: g, unidad: 'g', comidaId, fecha, origen: 'busqueda' }, d)

describe('Edición del diario (entrega 5)', () => {
  it('duplicar una entrada', async () => {
    const d = nuevaDB()
    const e = await anadir(d, '2026-11-30', 'desayuno')
    await duplicarEntrada(e.id, d)
    const lista = await entradasDelDia('2026-11-30', d)
    expect(lista).toHaveLength(2)
    expect(lista.every((x) => x.gramos === 50)).toBe(true)
  })
  it('repetir el desayuno de ayer', async () => {
    const d = nuevaDB()
    await anadir(d, '2026-11-29', 'desayuno', 60)
    await anadir(d, '2026-11-29', 'desayuno', 40)
    await anadir(d, '2026-11-29', 'comida', 100)
    const nuevas = await repetirComidaDeAyer('2026-11-30', 'desayuno', d)
    expect(nuevas).toHaveLength(2)
    expect((await entradasDelDia('2026-11-30', d)).map((x) => x.gramos).sort()).toEqual([40, 60])
  })
  it('repetir sin nada ayer no añade', async () => {
    expect(await repetirComidaDeAyer('2026-11-30', 'cena', nuevaDB())).toEqual([])
  })
  it('mover y deshacer', async () => {
    const d = nuevaDB()
    const e = await anadir(d, '2026-11-30', 'cena')
    const previas = await moverEntradas([e.id], { fecha: '2026-12-01', comidaId: 'comida' }, d)
    expect(await idsDe('2026-12-01', 'comida', d)).toEqual([e.id])
    await devolverEntradas(previas, d)
    expect(await idsDe('2026-11-30', 'cena', d)).toEqual([e.id])
  })
  it('vaciar varias y deshacer', async () => {
    const d = nuevaDB()
    await anadir(d, '2026-11-30', 'desayuno')
    await anadir(d, '2026-11-30', 'comida')
    const ids = await idsDe('2026-11-30', undefined, d)
    await eliminarEntradas(ids, d)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(0)
    await restaurarEntradas(ids, d)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(2)
  })
  it('copiar día al portapapeles y pegar (añadir o sustituir)', async () => {
    const d = nuevaDB()
    await anadir(d, '2026-11-29', 'desayuno', 60)
    await anadir(d, '2026-11-29', 'cena', 80)
    await anadir(d, '2026-11-30', 'comida', 100)
    expect(await copiarDiaAlPortapapeles('2026-11-29', d)).toBe(2)
    expect(await leerPortapapeles(d)).toBe('2026-11-29')
    await pegarDia('2026-11-29', '2026-11-30', 'anadir', d)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(3)
    const r = await pegarDia('2026-11-29', '2026-11-30', 'sustituir', d)
    const hoy = await entradasDelDia('2026-11-30', d)
    expect(hoy.map((x) => x.comidaId).sort()).toEqual(['cena', 'desayuno'])
    // Deshacer el sustituir
    await eliminarEntradas(r.nuevas, d)
    await restaurarEntradas(r.borradas, d)
    expect(await entradasDelDia('2026-11-30', d)).toHaveLength(3)
  })
})

describe('Registro rápido (ALI-07)', () => {
  it('kcal calculadas a partir de los macros', () => {
    expect(kcalManual({ proteina: 30, carbohidratos: 50, grasa: 10 })).toBe(410)
    expect(kcalManual({ kcal: 600 })).toBe(600)
    expect(kcalManual({})).toBeUndefined()
  })
  it('guarda una entrada manual', async () => {
    const d = nuevaDB()
    const e = await anadirManual({ nombre: 'Menú del día', kcal: 900, proteina: 40, carbohidratos: 90, grasa: 35 }, { fecha: '2026-11-30', comidaId: 'comida' }, d)
    expect(e.tipo).toBe('manual')
    expect(e.nutrientes.kcal).toBe(900)
    expect(e.alimentoId).toBeUndefined()
  })
  it('sin kcal ni macros falla', async () => {
    await expect(anadirManual({ nombre: 'x' }, { fecha: '2026-11-30', comidaId: 'cena' }, nuevaDB())).rejects.toThrow()
  })
})
