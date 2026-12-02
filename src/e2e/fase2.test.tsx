// @vitest-environment jsdom
/**
 * Pruebas de extremo a extremo de la fase 2 (entrega 11): la app entera (<App />) con la base en
 * IndexedDB, recorriendo cada flujo como lo haría el usuario, de pestaña en pestaña.
 * Flujos de 04_flujos_usuario.md adaptados a las decisiones tomadas: F-11 y F-12 con el entreno
 * sencillo (D16: Speediance y partido por duración, kcal prudentes o a mano).
 */
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import App from '../App'
import { aISO, deISO, sumarDias } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { cargarBaseAlimentos } from '../db/alimentos'
import { ahoraISO, db } from '../db/db'
import { entradasDelDia } from '../db/diario'
import { listarFases } from '../db/fases'
import { listarLotes } from '../db/lotes'
import { guardarObjetivoManual, guardarPerfil, objetivoVigente } from '../db/perfil'
import { registrarPeso } from '../db/peso'
import { listarRecetas } from '../db/recetas'
import { guardarDiaRevision, listarCheckins } from '../db/revision'

configure({ asyncUtilTimeout: 10000 })

const HOY = aISO(new Date())
const perfil = (cambios: Partial<Perfil> = {}): Perfil => ({
  sexo: 'H',
  fechaNacimiento: '1996-06-15',
  alturaCm: 180,
  pesoKg: 75,
  modoEntreno: 'entreno',
  nivelActividad: 'sentado',
  tipo: 'mantener',
  ritmoPctSemana: 0,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
  ...cambios,
})

beforeAll(async () => {
  await cargarBaseAlimentos()
}, 30000)

afterEach(async () => {
  cleanup()
  await Promise.all(
    [db.entradas, db.usos, db.recetas, db.lotes, db.entrenos, db.pesos, db.objetivos, db.ajustes, db.checkins, db.fases, db.dias, db.habituales, db.favoritos].map((t) => t.clear()),
  )
  await db.alimentos.where('fuente').equals('receta').delete()
})

const pestana = (nombre: string) => screen.getByRole('button', { name: new RegExp(`${nombre}$`) })
const abrirApp = () => render(<App />)

describe('Fase 2 de extremo a extremo', () => {
  it('F-09: crear una receta, cocinar un lote y comer una ración', async () => {
    await guardarPerfil(perfil({ modoEntreno: 'fijo', nivelActividad: 'ligero' }), new Date())
    const u = userEvent.setup()
    abrirApp()

    // 1-2. Plan → Nueva receta con dos ingredientes, peso final y raciones.
    await u.click(await screen.findByRole('button', { name: /Plan$/ }))
    await u.click(await screen.findByRole('button', { name: '＋ Nueva receta' }))
    await u.type(await screen.findByPlaceholderText(/Lentejas con verduras/), 'Lentejas con verduras')
    for (const [q, g] of [
      ['lentejas', '400'],
      ['zanahoria', '200'],
    ]) {
      await u.click(screen.getByRole('button', { name: '＋ Añadir' }))
      const hoja = screen.getByRole('dialog', { name: 'Añadir ingrediente' })
      await u.type(within(hoja).getByLabelText('Buscar ingrediente'), q)
      await u.click((await within(hoja).findAllByRole('button', { name: /kcal\/100 g/ }))[0])
      const cant = within(screen.getByRole('dialog')).getByLabelText(/Cantidad en crudo/)
      await u.clear(cant)
      await u.type(cant, g)
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Añadir a la receta' }))
    }
    await u.type(screen.getByLabelText(/Peso final cocinado/), '2100')
    await u.type(screen.getByLabelText(/Raciones/), '6')
    await u.click(screen.getByRole('button', { name: 'Crear receta' }))
    await waitFor(async () => expect(await listarRecetas()).toHaveLength(1))

    // 3. Abrir la receta → Cocinar lote de 2050 g.
    await u.click(await screen.findByRole('button', { name: /Lentejas con verduras/ }))
    await u.click(await screen.findByRole('button', { name: '🍳 Cocinar un lote' }))
    const hojaLote = screen.getByRole('dialog', { name: 'Cocinar Lentejas con verduras' })
    const peso = within(hojaLote).getByLabelText(/Peso cocinado de esta tanda/)
    await u.clear(peso)
    await u.type(peso, '2050')
    await u.click(within(hojaLote).getByRole('button', { name: 'Guardar lote' }))
    await waitFor(async () => expect(await listarLotes(HOY)).toHaveLength(1))

    // 4. ＋ → el lote sale arriba con lo que queda → 1 ración → Añadir.
    await u.click(screen.getByRole('button', { name: /Cancelar|Volver|Cerrar/ }))
    await u.click(await screen.findByRole('button', { name: 'Añadir' }))
    await u.click(await screen.findByRole('button', { name: /Lentejas con verduras.*quedan 2050 g/ }))
    const porcion = screen.getByRole('dialog', { name: 'Lentejas con verduras' })
    const racion = within(porcion).getByRole('button', { name: /1 ración ≈ \d+ g/ })
    const g = Number(racion.textContent!.match(/≈ (\d+) g/)![1])
    expect(Math.abs(g - 2050 / 6)).toBeLessThan(5)
    await u.click(racion)
    await u.click(within(porcion).getByRole('button', { name: /^Añadir a / }))
    expect(await screen.findByRole('button', { name: new RegExp(`Lentejas con verduras.*quedan ${(2050 - g).toLocaleString('es-ES')} g`) })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Hecho/ }))

    // De vuelta en Hoy: la ración está en el diario.
    expect((await screen.findAllByText(/Lentejas con verduras/)).length).toBeGreaterThan(0)
    const [e] = await entradasDelDia(HOY)
    expect(e.gramos).toBe(g)
    expect(e.loteId).toBeDefined()
  }, 60000)

  it('F-11 y F-12 (D16): Speediance con kcal a mano y partido con la estimación prudente suben el objetivo de hoy', async () => {
    await guardarPerfil(perfil(), new Date())
    await guardarObjetivoManual({ kcal: 2200, proteina: 120, grasa: 73, carbohidratos: 265 }, new Date())
    await registrarPeso(HOY, 75)
    const u = userEvent.setup()
    abrirApp()
    expect(await screen.findByText('de 2200 kcal')).toBeInTheDocument()

    // F-11: fuerza (Speediance) con mis kcal.
    await u.click(await screen.findByRole('button', { name: 'Añadir entreno' }))
    let hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
    await u.click(within(hoja).getByRole('radio', { name: /Speediance/ }))
    const kcal = within(hoja).getByLabelText(/kcal quemadas/)
    await u.clear(kcal)
    await u.type(kcal, '250')
    await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
    expect(await screen.findByText('de 2450 kcal')).toBeInTheDocument()

    // F-12: partido de 90 min → 715 kcal prudentes (75 % de 956), todo en carbohidratos.
    await u.click(await screen.findByRole('button', { name: 'Añadir entreno' }))
    hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
    await u.click(within(hoja).getByRole('radio', { name: /Partido de fútbol/ }))
    await waitFor(() => expect(within(hoja).getByLabelText(/kcal quemadas/)).toHaveValue('715'))
    await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
    expect(await screen.findByText('de 3165 kcal')).toBeInTheDocument()
    expect(screen.getAllByText(/\+965 kcal/).length).toBeGreaterThan(0)

    // En la pestaña Entreno aparecen las dos sesiones.
    await u.click(pestana('Entreno'))
    expect(await screen.findAllByText(/Speediance|Partido de fútbol/)).not.toHaveLength(0)
  }, 60000)

  it('F-13: pesarse desde Hoy y hacer la revisión semanal aceptando la propuesta', async () => {
    const inicio = new Date(sumarDias(HOY, -60) + 'T12:00:00')
    await guardarPerfil(perfil({ modoEntreno: 'fijo', nivelActividad: 'ligero', pesoKg: 80, tipo: 'perder', ritmoPctSemana: 0.5 }), inicio)
    await guardarObjetivoManual({ kcal: 2100, proteina: 160, grasa: 70, carbohidratos: 207.5 }, inicio)
    const t = ahoraISO()
    for (let i = 1; i <= 14; i++) {
      await db.entradas.add({ id: `e${i}`, fecha: sumarDias(HOY, -i), comidaId: 'comida', tipo: 'alimento', nombre: 'Arroz', cantidad: 100, unidad: 'g', gramos: 100, nutrientes: { kcal: 2200, proteina: 150, grasa: 70, carbohidratosDisponibles: 230 }, estado: 'comida', origen: 'busqueda', orden: 0, creadoEn: t, actualizadoEn: t })
    }
    for (let i = 0; i < 60; i++) await db.pesos.add({ id: `p${i}`, fecha: sumarDias(HOY, -60 + i), kg: 80 - (0.25 / 7) * i, creadoEn: t, actualizadoEn: t })
    await guardarDiaRevision(deISO(HOY).getDay()) // hoy toca la revisión
    const u = userEvent.setup()
    abrirApp()

    // 1. Pesarse en 2 toques.
    await u.click(await screen.findByRole('button', { name: '⚖️ Pesarme' }))
    await u.clear(screen.getByLabelText('Peso en kg'))
    await u.type(screen.getByLabelText('Peso en kg'), '77,8')
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/77,8 kg · tendencia/)).toBeInTheDocument()

    // 2. Aviso de la revisión → cifras y propuesta.
    await u.click(await screen.findByRole('button', { name: 'Ver' }))
    expect(await screen.findByText('Gasto real estimado')).toBeInTheDocument()
    const aceptar = await screen.findByRole('button', { name: /^Aceptar \d+ kcal/ })
    const propuesta = Number(aceptar.textContent!.replace(/\D/g, ''))
    expect(propuesta).not.toBe(2100)

    // 3. Aceptar → el objetivo de hoy cambia y el aviso desaparece.
    await u.click(aceptar)
    expect(await screen.findByText(`de ${propuesta.toLocaleString('es-ES')} kcal`)).toBeInTheDocument()
    expect((await objetivoVigente(HOY))?.kcal).toBe(propuesta)
    expect((await listarCheckins())[0].decision).toBe('aceptar')
    await waitFor(() => expect(screen.queryByText('📊 Toca la revisión semanal')).not.toBeInTheDocument())
  }, 60000)

  it('F-15: nueva fase desde Perfil y objetivo con el resumen de la actual', async () => {
    const inicio = new Date(sumarDias(HOY, -30) + 'T12:00:00')
    await guardarPerfil(perfil({ modoEntreno: 'fijo', nivelActividad: 'ligero', pesoKg: 80, tipo: 'perder', ritmoPctSemana: 0.5 }), inicio)
    await registrarPeso(sumarDias(HOY, -30), 80)
    await registrarPeso(sumarDias(HOY, -1), 78.5)
    const u = userEvent.setup()
    abrirApp()

    await u.click(await screen.findByRole('button', { name: /Progreso$/ }))
    await u.click(await screen.findByRole('button', { name: 'Perfil y objetivo' }))
    expect(await screen.findByText('Fase actual: Perder grasa')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Nueva fase' }))
    const hoja = await screen.findByRole('dialog', { name: 'Nueva fase' })
    expect(await within(hoja).findByText('Resumen de la fase que se cierra')).toBeInTheDocument()
    expect(await within(hoja).findByText(/80,0 → 78,5 kg/)).toBeInTheDocument()
    await u.click(within(hoja).getByRole('radio', { name: 'Mantener' }))
    expect(await within(hoja).findByText(/calculado con 78,5 kg/)).toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: 'Empezar fase' }))

    expect(await screen.findByText('Fase actual: Mantener')).toBeInTheDocument()
    expect(screen.getByText('Fases anteriores')).toBeInTheDocument()
    const fases = await listarFases()
    expect(fases).toHaveLength(1)
    expect(fases[0].tipo).toBe('perder')
    expect(fases[0].resumen?.pesoInicio).toBe(80)
  }, 60000)
})
