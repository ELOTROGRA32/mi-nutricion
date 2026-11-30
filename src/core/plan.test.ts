import { describe, expect, it } from 'vitest'
import { calcularObjetivo, desglose, palDe, validarPerfil, type Perfil } from './plan'

const hoy = new Date('2026-11-30T12:00:00')
const base: Perfil = {
  sexo: 'H',
  fechaNacimiento: '1996-06-15', // 30 años
  alturaCm: 180,
  pesoKg: 80,
  modoEntreno: 'fijo',
  nivelActividad: 'ligero',
  tipo: 'perder',
  ritmoPctSemana: 0.5,
  pesoObjetivoKg: 74,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
}

describe('Del perfil al objetivo', () => {
  it('caso de la especificación: 2319 kcal', () => {
    const o = calcularObjetivo(base, hoy)
    expect(o.edad).toBe(30)
    expect(o.bmr).toBe(1780)
    expect(o.tdee).toBeCloseTo(2759, 6)
    expect(o.macros.kcal).toBeCloseTo(2319, 6)
    expect(o.macros.proteina).toBeCloseTo(128, 6)
    expect(o.kgPorSemana).toBeCloseTo(0.4, 6)
    expect(o.semanasHastaObjetivo).toBe(15) // 6 kg / 0,4
    expect(o.formulaBmr).toBe('Mifflin-St Jeor')
  })
  it('modo según entrenamiento usa el PAL sin ejercicio y avisa', () => {
    const o = calcularObjetivo({ ...base, modoEntreno: 'entreno', nivelActividad: 'de_pie_a_ratos' }, hoy)
    expect(o.pal).toBe(1.5)
    expect(o.avisos.some((a) => a.includes('según entrenamiento'))).toBe(true)
  })
  it('nivel no válido para el modo lanza error', () => {
    expect(() => palDe({ modoEntreno: 'entreno', nivelActividad: 'ligero' })).toThrow()
  })
  it('con % de grasa usa Katch-McArdle', () => {
    const o = calcularObjetivo({ ...base, grasaPct: 20 }, hoy)
    expect(o.formulaBmr).toBe('Katch-McArdle')
    expect(o.bmr).toBeCloseTo(1752.4, 6)
  })
  it('mantener ignora el ritmo', () => {
    const o = calcularObjetivo({ ...base, tipo: 'mantener', ritmoPctSemana: 1 }, hoy)
    expect(o.ajuste).toBe(0)
    expect(o.semanasHastaObjetivo).toBeUndefined()
  })
  it('el desglose explica cada paso', () => {
    const d = desglose(base, calcularObjetivo(base, hoy))
    expect(d.map((l) => l.concepto)).toEqual([
      'Metabolismo basal',
      'Actividad diaria',
      'Déficit para perder grasa',
      'Objetivo diario',
      'Proteínas',
      'Grasas',
      'Carbohidratos',
    ])
    expect(d[0].valor).toBe('1780 kcal')
    expect(d[3].valor).toBe('2319 kcal')
  })
})

describe('Validación del onboarding', () => {
  it('perfil correcto sin errores', () => {
    expect(validarPerfil(base, hoy)).toEqual({})
  })
  it('detecta datos fuera de rango', () => {
    const e = validarPerfil({ ...base, alturaCm: 90, pesoKg: 500, fechaNacimiento: '2020-01-01' }, hoy)
    expect(Object.keys(e).sort()).toEqual(['alturaCm', 'fechaNacimiento', 'pesoKg'])
  })
  it('peso objetivo incoherente con el tipo', () => {
    expect(validarPerfil({ ...base, pesoObjetivoKg: 85 }, hoy).pesoObjetivoKg).toBeDefined()
  })
})
