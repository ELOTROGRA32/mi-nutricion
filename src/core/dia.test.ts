import { describe, expect, it } from 'vitest'
import { estadoPunto, resumirDia, type EntradaResumen } from './dia'
import { cuadriculaMes, etiquetaFecha, lunesDe, semanaDe, sumarDias } from './fechas'
import { REPARTO_DEFECTO } from './objetivos'

const entrada = (comidaId: string, kcal: number, extra: Partial<EntradaResumen> = {}): EntradaResumen => ({
  id: `${comidaId}-${kcal}`,
  comidaId,
  nombre: 'x',
  gramos: 100,
  unidad: 'g',
  cantidad: 100,
  nutrientes: { kcal, proteina: kcal / 20, grasa: 0, carbohidratosDisponibles: kcal / 8, fibra: 1 },
  estado: 'comida',
  orden: 0,
  ...extra,
})
const objetivo = { kcal: 2000, proteina: 160, grasa: 60, carbohidratos: 200 }
const base = { objetivo, reparto: REPARTO_DEFECTO, reasignacion: { activa: true, modo: 'proporcional' as const } }

describe('Resumen del día', () => {
  it('totales, restantes y estado', () => {
    const r = resumirDia({ ...base, entradas: [entrada('desayuno', 300), entrada('comida', 900)], dia: 'hoy', minutosAhora: 15 * 60 })
    expect(r.consumido.kcal).toBe(1200)
    expect(r.restante.kcal).toBe(800)
    expect(r.estado).toBe('por_debajo')
    expect(r.consumido.carbohidratos).toBeCloseTo(300 / 8 + 1 + 900 / 8 + 1, 9) // totales = disponibles + fibra
  })
  it('las planificadas no suman', () => {
    const r = resumirDia({ ...base, entradas: [entrada('comida', 900, { estado: 'planificada' })], dia: 'hoy', minutosAhora: 8 * 60 })
    expect(r.consumido.kcal).toBe(0)
  })
  it('aplica la reasignación: desayuno corto → la comida sube', () => {
    const r = resumirDia({ ...base, entradas: [entrada('desayuno', 200), entrada('comida', 100)], dia: 'hoy', minutosAhora: 9 * 60 })
    const comida = r.comidas.find((c) => c.id === 'comida')!
    expect(r.comidas[0].terminada).toBe(true)
    expect(comida.ajustada).toBe(true)
    expect(comida.objetivo.kcal).toBeCloseTo(840, 9)
    expect(comida.objetivoOriginal.kcal).toBeCloseTo(700, 9)
  })
  it('sin reasignación, los objetivos originales', () => {
    const r = resumirDia({ ...base, reasignacion: { activa: false, modo: 'proporcional' }, entradas: [entrada('desayuno', 200), entrada('comida', 100)], dia: 'hoy', minutosAhora: 9 * 60 })
    expect(r.comidas.find((c) => c.id === 'comida')!.objetivo.kcal).toBeCloseTo(700, 9)
  })
  it('estado del punto', () => {
    expect(estadoPunto(0, 2000, false)).toBe('vacio')
    expect(estadoPunto(1900, 2000, true)).toBe('en_objetivo')
    expect(estadoPunto(800, 2000, true)).toBe('registrado')
  })
})

describe('Fechas', () => {
  it('semana de lunes a domingo', () => {
    expect(lunesDe('2026-11-30')).toBe('2026-11-30') // lunes
    expect(lunesDe('2026-12-06')).toBe('2026-11-30') // domingo
    expect(semanaDe('2026-12-02')).toHaveLength(7)
  })
  it('cruce de mes y de año', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('cuadrícula del mes empieza en lunes', () => {
    const c = cuadriculaMes(2026, 11) // diciembre 2026: el día 1 es martes
    expect(c[0]).toBeNull()
    expect(c[1]).toBe('2026-12-01')
    expect(c.filter(Boolean)).toHaveLength(31)
  })
  it('etiquetas', () => {
    expect(etiquetaFecha('2026-11-30', '2026-11-30')).toBe('Hoy')
    expect(etiquetaFecha('2026-11-29', '2026-11-30')).toBe('Ayer')
    expect(etiquetaFecha('2026-11-25', '2026-11-30')).toBe('miércoles, 25 de noviembre')
  })
})
