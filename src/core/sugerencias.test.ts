import { describe, expect, it } from 'vitest'
import { sumarDias } from './fechas'
import { claveGrupo, detectarRepetidas, puntuarSugerencias, type UsoDiario } from './sugerencias'

const u = (alimentoId: string, fecha: string, comidaId = 'desayuno'): UsoDiario => ({ alimentoId, comidaId, fecha })

describe('Sugerencias por comida y día de la semana (ALI-08, RN-44)', () => {
  // 2026-11-30 es lunes.
  const lunes = '2026-11-30'
  it('el lunes por la mañana sugiere lo habitual de los lunes', () => {
    const usos: UsoDiario[] = []
    for (let s = 1; s <= 4; s++) usos.push(u('tortitas', sumarDias(lunes, -7 * s))) // 4 lunes
    for (let d = 1; d <= 6; d++) usos.push(u('tostada', sumarDias(lunes, -d))) // martes a domingo de la semana pasada
    const r = puntuarSugerencias(usos, 'desayuno', lunes)
    expect(r[0].alimentoId).toBe('tortitas')
    // Un martes gana la tostada.
    expect(puntuarSugerencias(usos, 'desayuno', sumarDias(lunes, 1))[0].alimentoId).toBe('tostada')
  })

  it('solo cuenta esa comida, con ≥ 2 usos y antes de la fecha', () => {
    const usos = [u('a', '2026-11-20'), u('a', '2026-11-21'), u('b', '2026-11-20'), u('c', '2026-11-20', 'cena'), u('c', '2026-11-21', 'cena'), u('d', lunes), u('d', lunes)]
    expect(puntuarSugerencias(usos, 'desayuno', lunes).map((x) => x.alimentoId)).toEqual(['a'])
  })

  it('sin historial: vacío sin errores', () => {
    expect(puntuarSugerencias([], 'desayuno', lunes)).toEqual([])
  })

  it('lo de hace más de 90 días no cuenta', () => {
    expect(puntuarSugerencias([u('a', '2026-01-01'), u('a', '2026-01-02')], 'desayuno', lunes)).toEqual([])
  })
})

describe('Comidas que se repiten (REC-04, RN-45)', () => {
  const hoy = '2026-11-30'
  const desayuno = (fecha: string, ...ids: string[]) => ids.map((i) => u(i, fecha))
  it('tras el 3.er desayuno igual aparece el grupo', () => {
    const dos = [...desayuno('2026-11-20', 'avena', 'leche'), ...desayuno('2026-11-25', 'leche', 'avena')]
    expect(detectarRepetidas(dos, hoy)).toEqual([])
    const tres = [...dos, ...desayuno('2026-11-29', 'avena', 'leche')]
    const [g] = detectarRepetidas(tres, hoy)
    expect(g).toMatchObject({ comidaId: 'desayuno', alimentoIds: ['avena', 'leche'], veces: 3, ultimaFecha: '2026-11-29' })
    expect(g.clave).toBe(claveGrupo('desayuno', ['leche', 'avena']))
  })

  it('un solo alimento, otro conjunto o fuera de los 30 días no cuentan', () => {
    const usos = [
      ...desayuno('2026-10-01', 'avena', 'leche'),
      ...desayuno('2026-11-20', 'avena', 'leche'),
      ...desayuno('2026-11-21', 'avena', 'leche', 'platano'),
      ...desayuno('2026-11-22', 'avena', 'leche'),
      ...desayuno('2026-11-23', 'avena'),
      ...desayuno('2026-11-24', 'avena'),
      ...desayuno('2026-11-25', 'avena'),
    ]
    expect(detectarRepetidas(usos, hoy)).toEqual([])
  })

  it('el mismo alimento dos veces en la comida cuenta una', () => {
    const usos = ['2026-11-20', '2026-11-21', '2026-11-22'].flatMap((f) => desayuno(f, 'avena', 'avena', 'leche'))
    expect(detectarRepetidas(usos, hoy)[0].veces).toBe(3)
  })
})
