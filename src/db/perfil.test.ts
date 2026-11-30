import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Perfil } from '../core/plan'
import { NutricionDB } from './db'
import { fechaISO, guardarObjetivoManual, guardarPerfil, historialObjetivos, leerPerfil, objetivoVigente } from './perfil'

const bases: NutricionDB[] = []
function nuevaDB() {
  const d = new NutricionDB(`perfil-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})

const perfil: Perfil = {
  sexo: 'H',
  fechaNacimiento: '1996-06-15',
  alturaCm: 180,
  pesoKg: 80,
  modoEntreno: 'fijo',
  nivelActividad: 'ligero',
  tipo: 'perder',
  ritmoPctSemana: 0.5,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
}

describe('Perfil y objetivos', () => {
  it('guarda el perfil y crea el objetivo vigente', async () => {
    const d = nuevaDB()
    const hoy = new Date('2026-11-30T12:00:00')
    await guardarPerfil(perfil, hoy, d)
    expect(await leerPerfil(d)).toEqual(perfil)
    const o = await objetivoVigente('2026-11-30', d)
    expect(o?.kcal).toBeCloseTo(2319, 6)
    expect(o?.desglose?.bmr).toBe(1780)
    expect(await objetivoVigente('2026-11-29', d)).toBeUndefined()
  })
  it('conserva el historial: cada fecha una versión', async () => {
    const d = nuevaDB()
    await guardarPerfil(perfil, new Date('2026-11-30T12:00:00'), d)
    await guardarPerfil({ ...perfil, pesoKg: 78 }, new Date('2026-12-14T12:00:00'), d)
    expect(await historialObjetivos(d)).toHaveLength(2)
    expect((await objetivoVigente('2026-12-01', d))?.vigenteDesde).toBe('2026-11-30')
    expect((await objetivoVigente('2026-12-20', d))?.vigenteDesde).toBe('2026-12-14')
  })
  it('el mismo día sustituye la versión', async () => {
    const d = nuevaDB()
    const hoy = new Date('2026-11-30T12:00:00')
    await guardarPerfil(perfil, hoy, d)
    await guardarPerfil({ ...perfil, pesoKg: 79 }, hoy, d)
    expect(await historialObjetivos(d)).toHaveLength(1)
  })
  it('ajuste manual queda marcado como personalizado', async () => {
    const d = nuevaDB()
    const hoy = new Date('2026-11-30T12:00:00')
    await guardarPerfil(perfil, hoy, d)
    const m = await guardarObjetivoManual({ kcal: 2200, proteina: 150, grasa: 70, carbohidratos: 240 }, hoy, d)
    expect(m.personalizado).toBe(true)
    expect((await objetivoVigente(fechaISO(hoy), d))?.kcal).toBe(2200)
  })
})
