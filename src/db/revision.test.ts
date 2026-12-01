import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { sumarDias } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { exportarDatos, importarDatos, leerCopia, resumirCopia } from './copia'
import { ahoraISO, NutricionDB } from './db'
import { calcularResumen, deshacerFase, empezarFase, faseActual, listarFases } from './fases'
import { guardarObjetivoManual, guardarPerfil, leerPerfil, objetivoVigente } from './perfil'
import { decidirRevision, deshacerRevision, guardarDiaRevision, listarCheckins, marcarIncompleto, prepararRevision, revisionPendiente } from './revision'

const bases: NutricionDB[] = []
const nueva = () => {
  const d = new NutricionDB(`revision-${Math.random()}`)
  bases.push(d)
  return d
}
afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete()
})

const HOY = '2026-12-14' // lunes
const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'perder', ritmoPctSemana: 0.5, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }

/** 14 días de 2200 kcal y pesajes diarios bajando 0,25 kg/semana desde 60 días antes. */
async function conDatos(d: NutricionDB, kcal = 2200) {
  await guardarPerfil(perfil, new Date('2026-10-01T12:00:00'), d)
  await guardarObjetivoManual({ kcal: 2100, proteina: 160, grasa: 70, carbohidratos: 207.5 }, new Date('2026-10-01T12:00:00'), d)
  const t = ahoraISO()
  for (let i = 1; i <= 14; i++) {
    const fecha = sumarDias(HOY, -i)
    await d.entradas.add({ id: `e${i}`, fecha, comidaId: 'comida', tipo: 'alimento', nombre: i % 2 ? 'Arroz' : 'Pollo', cantidad: 100, unidad: 'g', gramos: 100, nutrientes: { kcal, proteina: 150, grasa: 70, carbohidratosDisponibles: 230 }, estado: 'comida', origen: 'busqueda', orden: 0, creadoEn: t, actualizadoEn: t })
  }
  for (let i = 0; i < 60; i++) await d.pesos.add({ id: `p${i}`, fecha: sumarDias(HOY, -60 + i), kg: 80 - (0.25 / 7) * i, creadoEn: t, actualizadoEn: t })
}

describe('Revisión semanal en la base', () => {
  it('propone, se acepta (objetivo «checkin») y se deshace; saltar no cambia nada', async () => {
    const d = nueva()
    await conDatos(d)
    const datos = (await prepararRevision(HOY, d))!
    const r = datos.resultado
    expect(r.validos7).toBe(7)
    expect(r.tdeeReal!).toBeGreaterThan(2400)
    expect(r.propuestaKcal).toBeDefined()
    const u = await decidirRevision(datos, 'aceptar', d)
    const o = (await objetivoVigente(HOY, d))!
    expect(o).toMatchObject({ kcal: r.propuestaKcal, proteina: 160, origen: 'checkin' })
    expect(await revisionPendiente(HOY, d)).toBe(false)
    await deshacerRevision(u, d)
    expect((await objetivoVigente(HOY, d))!.kcal).toBe(2100)
    expect(await listarCheckins(d)).toHaveLength(0)

    await decidirRevision(datos, 'saltar', d)
    expect((await objetivoVigente(HOY, d))!.kcal).toBe(2100)
    expect((await listarCheckins(d))[0].decision).toBe('saltar')
  })

  it('pendiente desde el día elegido; un día marcado incompleto se excluye', async () => {
    const d = nueva()
    await conDatos(d)
    await guardarDiaRevision(1, d) // lunes = HOY
    expect(await revisionPendiente(HOY, d)).toBe(true)
    await marcarIncompleto(sumarDias(HOY, -1), true, d)
    const r = (await prepararRevision(HOY, d))!.resultado
    expect(r.validos7).toBe(6)
    expect(r.dias[13]).toMatchObject({ valido: false, motivo: 'marcado incompleto' })
    await marcarIncompleto(sumarDias(HOY, -1), false, d)
    expect((await prepararRevision(HOY, d))!.resultado.validos7).toBe(7)
  })

  it('la copia de seguridad incluye revisiones y fases', async () => {
    const d = nueva()
    await conDatos(d)
    await decidirRevision((await prepararRevision(HOY, d))!, 'mantener', d)
    await empezarFase({ tipo: 'mantener', ritmoPctSemana: 0 }, HOY, d)
    const { copia } = leerCopia(JSON.stringify(await exportarDatos(d)))
    expect(resumirCopia(copia!)).toMatchObject({ checkins: 1, fases: 2 })
    const destino = nueva()
    await importarDatos(copia!, destino)
    expect(await listarCheckins(destino)).toHaveLength(1)
    expect(await listarFases(destino)).toHaveLength(1)
  })
})

describe('Fases en la base (SEG-07)', () => {
  it('nueva fase: cierra la actual con resumen, recalcula el objetivo y se deshace', async () => {
    const d = nueva()
    await conDatos(d)
    const actual = (await faseActual(HOY, d))!
    expect(actual).toMatchObject({ virtual: true, tipo: 'perder', inicio: '2026-10-01' })
    const u = await empezarFase({ tipo: 'mantener', ritmoPctSemana: 0 }, HOY, d)
    const [cerrada] = await listarFases(d)
    expect(cerrada).toMatchObject({ tipo: 'perder', inicio: '2026-10-01', fin: sumarDias(HOY, -1) })
    expect(cerrada.resumen!.diasRegistrados).toBe(14)
    expect(cerrada.resumen!.top.map((x) => x.nombre).sort()).toEqual(['Arroz', 'Pollo'])
    expect(await faseActual(HOY, d)).toMatchObject({ tipo: 'mantener', inicio: HOY })
    expect(await leerPerfil(d)).toMatchObject({ tipo: 'mantener', ritmoPctSemana: 0 })
    expect((await objetivoVigente(HOY, d))!.origen).toBe('calculo')
    await deshacerFase(u, d)
    expect(await listarFases(d)).toHaveLength(0)
    expect(await leerPerfil(d)).toMatchObject({ tipo: 'perder' })
    expect((await objetivoVigente(HOY, d))!.kcal).toBe(2100)
  })

  it('el resumen calcula medias y gasto real del periodo', async () => {
    const d = nueva()
    await conDatos(d)
    const r = await calcularResumen(sumarDias(HOY, -14), sumarDias(HOY, -1), d)
    expect(r.medias!.kcal).toBe(2200)
    expect(r.tdeeReal!).toBeGreaterThan(2350)
  })
})
