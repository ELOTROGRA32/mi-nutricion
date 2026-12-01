import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import type { Perfil } from '../core/plan'
import { NutricionDB } from './db'
import { exportarDatos, importarDatos, leerCopia, resumirCopia } from './copia'
import { actualizarSesion, eliminarSesion, guardarFactor, kcalContadas, kcalEntrenoPorDia, leerFactor, pesoParaFecha, registrarSesion, restaurarSesion, sesionesDelDia } from './entreno'
import { registrarPeso } from './peso'
import { guardarPerfil } from './perfil'

const bases: NutricionDB[] = []
const nueva = () => {
  const d = new NutricionDB(`entreno-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})
const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'entreno', nivelActividad: 'sentado', tipo: 'mantener', ritmoPctSemana: 0, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }

describe('Sesiones de entrenamiento', () => {
  it('usa el último pesaje hasta la fecha o, si no hay, el peso del perfil', async () => {
    const d = nueva()
    await guardarPerfil(perfil, new Date('2026-11-01T12:00:00'), d)
    expect(await pesoParaFecha('2026-11-30', d)).toBe(80)
    await registrarPeso('2026-11-20', 75, d)
    await registrarPeso('2026-12-05', 74, d)
    expect(await pesoParaFecha('2026-11-30', d)).toBe(75)
  })

  it('registrar un partido guarda el MET, las kcal netas y la estimación prudente', async () => {
    const d = nueva()
    await registrarPeso('2026-11-29', 75, d)
    const s = await registrarSesion({ fecha: '2026-11-30', actividad: 'partido', minutos: 90, distanciaKm: 9 }, d)
    expect(s.met).toBe(9.5)
    expect(s.kcalNetas).toBeCloseTo(956.25, 2)
    expect(s.kcalEstimadas).toBe(715)
    expect(s.distanciaKm).toBeUndefined() // no aplica al fútbol
    expect(await kcalEntrenoPorDia('2026-11-30', '2026-11-30', d)).toEqual({ '2026-11-30': 715 })
  })

  it('las kcal escritas a mano son las que cuentan', async () => {
    const d = nueva()
    await registrarPeso('2026-11-29', 75, d)
    await registrarSesion({ fecha: '2026-11-30', actividad: 'speediance', minutos: 45, kcalManual: 180 }, d)
    await registrarSesion({ fecha: '2026-11-30', actividad: 'correr', minutos: 30, distanciaKm: 5 }, d)
    const l = await sesionesDelDia('2026-11-30', d)
    const a = l.find((s) => s.kcalManual !== undefined)!
    const b = l.find((s) => s.kcalManual === undefined)!
    expect(kcalContadas(a)).toBe(180)
    expect((await kcalEntrenoPorDia('2026-11-30', '2026-11-30', d))['2026-11-30']).toBe(180 + b.kcalEstimadas!)
  })

  it('una sesión de la v0.12.0 (sin estimación guardada) cuenta el 75 %', () => {
    expect(kcalContadas({ kcalNetas: 956.25 })).toBe(715)
  })

  it('editar recalcula; eliminar y restaurar', async () => {
    const d = nueva()
    await registrarPeso('2026-11-29', 80, d)
    const s = await registrarSesion({ fecha: '2026-11-30', actividad: 'speediance', minutos: 60 }, d)
    expect(s.kcalNetas).toBe(200)
    await actualizarSesion(s.id, { fecha: '2026-11-30', actividad: 'speediance', minutos: 90 }, d)
    expect((await sesionesDelDia('2026-11-30', d))[0].kcalNetas).toBe(300)
    await eliminarSesion(s.id, d)
    expect(await sesionesDelDia('2026-11-30', d)).toHaveLength(0)
    await restaurarSesion(s.id, d)
    expect(await sesionesDelDia('2026-11-30', d)).toHaveLength(1)
  })

  it('valida la duración', async () => {
    const d = nueva()
    await expect(registrarSesion({ fecha: '2026-11-30', actividad: 'correr', minutos: 0 }, d)).rejects.toThrow()
  })

  it('factor de compensación: 75 % por defecto, entre 50 y 100 %', async () => {
    const d = nueva()
    expect(await leerFactor(d)).toBe(0.75)
    await guardarFactor(0.6, d)
    expect(await leerFactor(d)).toBe(0.6)
    await expect(guardarFactor(1.2, d)).rejects.toThrow()
  })

  it('la copia de seguridad incluye los entrenamientos', async () => {
    const d = nueva()
    await registrarSesion({ fecha: '2026-11-30', actividad: 'correr', minutos: 50, distanciaKm: 10 }, d)
    const { copia } = leerCopia(JSON.stringify(await exportarDatos(d)))
    expect(resumirCopia(copia!).entrenos).toBe(1)
    const destino = nueva()
    await importarDatos(copia!, destino)
    expect(await sesionesDelDia('2026-11-30', destino)).toHaveLength(1)
  })

  it('migrar de la versión 4 a la 5 conserva los datos', async () => {
    const nombre = `migracion-${Math.random()}`
    const v4 = new Dexie(nombre)
    v4.version(4).stores({ alimentos: 'id, nombreNormalizado, codigoBarras, fuente', entradas: 'id, fecha, [fecha+comidaId], alimentoId', dias: 'fecha', pesos: 'id, fecha', usos: '++id, [alimentoId+fechaHora], [comidaId+fechaHora]', favoritos: 'id, orden', ajustes: 'clave', objetivos: 'id, vigenteDesde', habituales: 'id, orden', pasos: 'id, fecha' })
    await v4.table('pesos').add({ id: 'p1', fecha: '2026-11-30', kg: 80, creadoEn: 'x', actualizadoEn: 'x' })
    v4.close()
    const d = new NutricionDB(nombre)
    bases.push(d)
    expect(await d.pesos.count()).toBe(1)
    expect(await d.entrenos.count()).toBe(0)
  })
})
