import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { diasPartidoHabituales, exportarPlanMd, resumenChat, tituloFecha } from '../core/chat'
import { instruccionesChat, leerMd } from '../core/importarMd'
import type { Perfil } from '../core/plan'
import { datosInstrucciones, datosResumenChat, guardarPreferenciasChat, leerListaExcluidos, leerPreferenciasChat, planParaExportar } from './chat'
import { cargarBaseAlimentos } from './alimentos'
import { NutricionDB, type Alimento } from './db'
import { anadirEntrada } from './diario'
import { registrarSesion } from './entreno'
import { importarPlan, prepararPlan } from './importarPlan'
import { registrarPasos } from './pasos'
import { guardarPerfil } from './perfil'
import { registrarPeso } from './peso'

const d = new NutricionDB(`chat-${Math.random()}`)
beforeAll(async () => {
  await d.open()
  await cargarBaseAlimentos(d)
})
afterAll(async () => {
  await d.delete()
})

const perfil: Perfil = {
  sexo: 'H',
  fechaNacimiento: '1990-03-10',
  alturaCm: 178,
  pesoKg: 80,
  modoEntreno: 'entreno',
  nivelActividad: 'sentado',
  tipo: 'perder',
  ritmoPctSemana: 0.5,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
}

const primero = async (prefijo: string) => (await d.alimentos.where('nombreNormalizado').startsWith(prefijo).first()) as Alimento

describe('Exportar el plan (IMP-04)', () => {
  it('título con el día y la fecha', () => {
    expect(tituloFecha('2026-12-07')).toBe('Lunes 07/12/2026')
    expect(tituloFecha('2026-12-13')).toBe('Domingo 13/12/2026')
  })

  it('exportar y volver a importar da lo mismo (días, comidas, alimentos y cantidades)', async () => {
    const avena = await primero('avena')
    const leche = await primero('leche')
    const merluza = await primero('merluza')
    await anadirEntrada({ alimento: avena, cantidad: 60, unidad: 'g', comidaId: 'desayuno', fecha: '2027-02-01', origen: 'plan', plan: true }, d)
    await anadirEntrada({ alimento: leche, cantidad: 250, unidad: 'ml', comidaId: 'desayuno', fecha: '2027-02-01', origen: 'plan', plan: true }, d)
    await anadirEntrada({ alimento: merluza, cantidad: 200, unidad: 'g', comidaId: 'cena', fecha: '2027-02-01', origen: 'plan', plan: true }, d)
    await anadirEntrada({ alimento: merluza, cantidad: 180, unidad: 'g', comidaId: 'cena', fecha: '2027-02-03', origen: 'plan', plan: true }, d)
    // Lo comido no se exporta.
    await anadirEntrada({ alimento: avena, cantidad: 30, unidad: 'g', comidaId: 'merienda', fecha: '2027-02-01', origen: 'busqueda' }, d)

    const dias = await planParaExportar('2027-02-01', '2027-02-07', d)
    expect(dias.map((x) => [x.fecha, x.comidas.map((c) => c.nombre)])).toEqual([
      ['2027-02-01', ['Desayuno', 'Cena']],
      ['2027-02-03', ['Cena']],
    ])
    const md = exportarPlanMd({ nombre: 'Semana 1', dias })
    expect(md).toMatch(/^---\ntipo: plan\nnombre: Semana 1\ninicio: 2027-02-01\n---/)
    expect(md).toContain('# Lunes 01/02/2027 · ')
    expect(md).toContain('## Desayuno · ')
    expect(md).toMatch(/- .+: 250 ml · \d+ kcal/)

    const l = leerMd(md)
    expect(l.noEntendidas).toEqual([])
    if (l.doc?.tipo !== 'plan') throw new Error('no es plan')
    expect(l.doc.plan.dias.map((x) => [x.fecha, x.comidas.map((c) => [c.nombre, c.alimentos.map((a) => [a.cantidad, a.unidad])])])).toEqual([
      ['2027-02-01', [['Desayuno', [[60, 'g'], [250, 'ml']]], ['Cena', [[200, 'g']]]]],
      ['2027-02-03', [['Cena', [[180, 'g']]]]],
    ])
    // Y al importarlo en otra semana se emparejan solos los mismos alimentos.
    const p = await prepararPlan(l.doc.plan, undefined, d)
    expect(p.dias.flatMap((x) => x.comidas.flatMap((c) => c.alimentos.map((a) => a.alimento?.id)))).toEqual([avena.id, leche.id, merluza.id, merluza.id])
    const r = await importarPlan(p, '2027-02-01', 'sustituir', d)
    expect(r.borradas).toHaveLength(4)
    expect(r.nuevas).toHaveLength(4)
    const otra = exportarPlanMd({ nombre: 'Semana 1', dias: await planParaExportar('2027-02-01', '2027-02-07', d) })
    expect(otra).toBe(md)
  })

  it('sin nada planificado: un archivo sin días', () => {
    expect(exportarPlanMd({ dias: [] })).toBe('---\ntipo: plan\n---\n')
  })
})

describe('Instrucciones y resumen para tu chat', () => {
  it('días de partido: los que se repiten', () => {
    expect(diasPartidoHabituales(['2026-11-07', '2026-11-14', '2026-11-18', '2026-11-21'])).toEqual([6])
    expect(diasPartidoHabituales(['2026-11-07'])).toEqual([])
  })

  it('las instrucciones llevan tus exclusiones y tus días de partido', async () => {
    await guardarPerfil(perfil, new Date('2026-11-01T12:00:00'), d)
    expect(leerListaExcluidos('gambas, cilantro;  hígado\n')).toEqual(['gambas', 'cilantro', 'hígado'])
    await guardarPreferenciasChat({ excluidos: ['gambas', 'cilantro', 'gambas'] }, d)
    expect(await leerPreferenciasChat(d)).toEqual({ excluidos: ['gambas', 'cilantro'] })
    // Dos sábados con partido → detectado.
    await registrarSesion({ fecha: '2026-11-21', actividad: 'partido', minutos: 90 }, d)
    await registrarSesion({ fecha: '2026-11-28', actividad: 'partido', minutos: 90 }, d)
    const datos = await datosInstrucciones('2026-12-03', d)
    expect(datos.diasDetectados).toEqual([6])
    expect(datos.partido?.dias).toEqual([6])
    expect(datos.partido?.kcalExtra).toBeGreaterThan(300)
    const t = instruccionesChat(datos)
    expect(t).toContain('No incluyas nunca: gambas, cilantro.')
    expect(t).toMatch(/Juego partido de fútbol: sábado; esos días mi objetivo sube unas \d+0 kcal/)
    expect(t).toContain('Mis comidas: Desayuno')
    // Elegidos a mano mandan sobre los detectados.
    await guardarPreferenciasChat({ excluidos: [], diasPartido: [3, 7] }, d)
    const t2 = instruccionesChat(await datosInstrucciones('2026-12-03', d))
    expect(t2).toContain('Juego partido de fútbol: miércoles y domingo')
    expect(t2).not.toContain('No incluyas')
  })

  it('resumen de 14 días: medias, peso, entreno y pasos; sin nombre ni fecha de nacimiento', async () => {
    const arroz = await primero('arroz')
    for (const f of ['2026-11-25', '2026-11-26', '2026-11-27']) {
      await anadirEntrada({ alimento: arroz, cantidad: 100, unidad: 'g', comidaId: 'comida', fecha: f, origen: 'busqueda' }, d)
    }
    // Lo planificado y hoy no cuentan.
    await anadirEntrada({ alimento: arroz, cantidad: 500, unidad: 'g', comidaId: 'cena', fecha: '2026-11-26', origen: 'plan', plan: true }, d)
    await anadirEntrada({ alimento: arroz, cantidad: 500, unidad: 'g', comidaId: 'cena', fecha: '2026-12-03', origen: 'busqueda' }, d)
    await registrarPeso('2026-11-20', 80, d)
    await registrarPeso('2026-12-01', 79.2, d)
    await registrarPasos('2026-11-25', 9000, d)
    await registrarPasos('2026-11-26', 11000, d)
    const datos = await datosResumenChat('2026-12-03', d)
    expect(datos.desde).toBe('2026-11-19')
    expect(datos.hasta).toBe('2026-12-02')
    expect(datos.diasRegistrados).toBe(3)
    expect(datos.medias!.kcal).toBeCloseTo(datos.comidas![0].kcal, 0)
    expect(datos.comidas).toEqual([{ nombre: 'Comida', kcal: expect.any(Number), pct: 100 }])
    expect(datos.pasosMedia).toBe(10000)
    expect(datos.entreno.find((e) => e.actividad === 'Partido de fútbol')?.sesiones).toBe(2)
    const t = resumenChat(datos)
    expect(t).toContain('Resumen de mis últimos 14 días (del 19/11 al 2/12)')
    expect(t).toContain('- Yo: hombre, 36 años, 178 cm. Objetivo: perder grasa a un 0,5 % del peso por semana.')
    expect(t).toContain('- Peso: 80 → 79,2 kg')
    expect(t).toContain('- Días registrados: 3 de 14')
    expect(t).toMatch(/- Entreno: Partido de fútbol ×2 \(\d+ kcal\)\./)
    expect(t).toContain('- Pasos: media de 10000 al día (objetivo 8000).')
    expect(t).toMatch(/Lo que más kcal me aporta: arroz/)
    expect(t).not.toMatch(/1990|10\/03|03-10/)
    expect(t.endsWith('Lo que te pido:')).toBe(true)
  })
})
