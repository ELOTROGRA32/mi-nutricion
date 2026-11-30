import { describe, expect, it } from 'vitest'
import { REPARTO_DEFECTO, type ObjetivoMacros } from './objetivos'
import { comidasTerminadas, objetivosAjustados, type ConfigReasignacion } from './reasignacion'

const dia: ObjetivoMacros = { kcal: 2000, proteina: 160, grasa: 60, carbohidratos: 200 }
const m = (kcal: number, proteina = 0, grasa = 0, carbohidratos = 0): ObjetivoMacros => ({ kcal, proteina, grasa, carbohidratos })
const prop: ConfigReasignacion = { activa: true, modo: 'proporcional' }
const sig: ConfigReasignacion = { activa: true, modo: 'siguiente' }
const porId = (r: ReturnType<typeof objetivosAjustados>) => Object.fromEntries(r.map((x) => [x.id, x.ajustado.kcal]))

describe('Comidas terminadas', () => {
  const reparto = REPARTO_DEFECTO
  it('las anteriores a la última con registros', () => {
    const t = comidasTerminadas({ reparto, conRegistros: new Set(['comida']), dia: 'hoy', minutosAhora: 9 * 60 })
    expect([...t]).toEqual(['desayuno'])
  })
  it('las que pasaron su franja horaria (desayuno a las 11:00)', () => {
    expect([...comidasTerminadas({ reparto, conRegistros: new Set(), dia: 'hoy', minutosAhora: 10 * 60 + 59 })]).toEqual([])
    expect([...comidasTerminadas({ reparto, conRegistros: new Set(), dia: 'hoy', minutosAhora: 11 * 60 })]).toEqual(['desayuno'])
  })
  it('días pasados: todas; futuros: ninguna', () => {
    expect(comidasTerminadas({ reparto, conRegistros: new Set(), dia: 'pasado', minutosAhora: 0 }).size).toBe(4)
    expect(comidasTerminadas({ reparto, conRegistros: new Set(['cena']), dia: 'futuro', minutosAhora: 0 }).size).toBe(0)
  })
})

describe('Reasignación proporcional (por defecto)', () => {
  it('desayuno corto: lo que sobra va sobre todo a comida y cena', () => {
    // Desayuno objetivo 500 (25 %), comido 200 → sobran 300 entre comida 35, merienda 10, cena 30 (total 75).
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(200) }, terminadas: new Set(['desayuno']), config: prop }))
    expect(r.desayuno).toBe(500) // conserva su objetivo original para mostrarlo
    expect(r.comida).toBeCloseTo(700 + 300 * (35 / 75), 9) // 840
    expect(r.merienda).toBeCloseTo(200 + 300 * (10 / 75), 9) // 240
    expect(r.cena).toBeCloseTo(600 + 300 * (30 / 75), 9) // 720
  })
  it('sin desayunar: todo el desayuno se reparte', () => {
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: {}, terminadas: new Set(['desayuno']), config: prop }))
    expect(r.comida + r.merienda + r.cena).toBeCloseTo(2000, 9)
  })
  it('exceso: se descuenta de las siguientes', () => {
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(800) }, terminadas: new Set(['desayuno']), config: prop }))
    expect(r.comida + r.merienda + r.cena).toBeCloseTo(1200, 9)
  })
  it('exceso enorme: ninguna comida baja de 0', () => {
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(2600) }, terminadas: new Set(['desayuno']), config: prop }))
    expect(Math.min(r.comida, r.merienda, r.cena)).toBe(0)
  })
  it('se aplica a cada macro por separado', () => {
    const r = objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(500, 10, 15, 70) }, terminadas: new Set(['desayuno']), config: prop })
    const comida = r.find((x) => x.id === 'comida')!.ajustado
    expect(comida.kcal).toBeCloseTo(700, 9) // kcal clavadas → sin cambio
    expect(comida.proteina).toBeCloseTo(56 + 30 * (35 / 75), 9) // faltaron 30 g de proteína
  })
  it('varias comidas terminadas acumulan su diferencia', () => {
    const r = porId(
      objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(300), comida: m(700) }, terminadas: new Set(['desayuno', 'comida']), config: prop }),
    )
    expect(r.merienda).toBeCloseTo(200 + 200 * (10 / 40), 9)
    expect(r.cena).toBeCloseTo(600 + 200 * (30 / 40), 9)
  })
  it('desactivada: objetivos originales', () => {
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(0) }, terminadas: new Set(['desayuno']), config: { activa: false, modo: 'proporcional' } }))
    expect(r.comida).toBe(700)
  })
})

describe('Reasignación a la siguiente comida', () => {
  it('todo lo que sobra va a la comida', () => {
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(200) }, terminadas: new Set(['desayuno']), config: sig }))
    expect(r.comida).toBe(1000)
    expect(r.merienda).toBe(200)
  })
  it('un exceso que deja la comida en 0 pasa a la siguiente', () => {
    const r = porId(objetivosAjustados({ objetivoDia: dia, reparto: REPARTO_DEFECTO, consumido: { desayuno: m(1300) }, terminadas: new Set(['desayuno']), config: sig }))
    expect(r.comida).toBe(0)
    expect(r.merienda).toBe(100)
  })
})
