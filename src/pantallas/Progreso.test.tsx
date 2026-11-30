// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { db, NutricionDB } from '../db/db'
import { deshacerPasos, objetivoPasos, pasosDelDia, pasosEntre, registrarPasos } from '../db/pasos'
import { listarPesos, registrarPeso, deshacerPeso } from '../db/peso'
import { guardarPerfil } from '../db/perfil'
import { exportarDatos, importarDatos } from '../db/copia'
import { ProveedorAvisos } from '../ui/componentes'
import Progreso from './Progreso'

configure({ asyncUtilTimeout: 5000 })
const hoy = aISO(new Date())
const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'perder', ritmoPctSemana: 0.5, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }

beforeAll(async () => {
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
})
afterEach(async () => {
  cleanup()
  await db.pesos.clear()
  await db.pasos.clear()
  await db.ajustes.delete('pasos.objetivo')
})
const pintar = () =>
  render(
    <ProveedorAvisos>
      <Progreso perfil={perfil} hoy={hoy} alAbrirPerfil={() => {}} />
    </ProveedorAvisos>,
  )

describe('Pasos (datos)', () => {
  it('uno por día, deshacer y fusión en la copia', async () => {
    const d = new NutricionDB(`pasos-${Math.random()}`)
    expect(await registrarPasos('2026-11-30', 8000, d)).toBeUndefined()
    const anterior = await registrarPasos('2026-11-30', 9500, d)
    expect(anterior).toBe(8000)
    expect(await pasosDelDia('2026-11-30', d)).toBe(9500)
    await deshacerPasos('2026-11-30', anterior, d)
    expect(await pasosDelDia('2026-11-30', d)).toBe(8000)
    await deshacerPasos('2026-11-30', undefined, d)
    expect(await pasosDelDia('2026-11-30', d)).toBeUndefined()
    await registrarPasos('2026-11-29', 12000, d)
    expect(await pasosEntre('2026-11-01', '2026-11-30', d)).toEqual({ '2026-11-29': 12000 })
    expect(await objetivoPasos(d)).toBe(8000)
    const copia = await exportarDatos(d)
    const otra = new NutricionDB(`pasos-${Math.random()}`)
    await importarDatos(copia, otra)
    expect(await pasosDelDia('2026-11-29', otra)).toBe(12000)
  })

  it('grasa opcional en el pesaje y deshacer la recupera', async () => {
    const d = new NutricionDB(`grasa-${Math.random()}`)
    await registrarPeso('2026-11-30', 80, d, 20)
    const r = await registrarPeso('2026-11-30', 79.5, d, 19.5)
    expect((await listarPesos(d))[0]).toMatchObject({ kg: 79.5, grasaPct: 19.5 })
    await deshacerPeso(r, d)
    expect((await listarPesos(d))[0]).toMatchObject({ kg: 80, grasaPct: 20 })
    await registrarPeso('2026-11-30', 80, d) // sin indicar grasa: no se toca
    expect((await listarPesos(d))[0].grasaPct).toBe(20)
    await registrarPeso('2026-11-30', 80, d, null) // quitarla
    expect((await listarPesos(d))[0].grasaPct).toBeUndefined()
  })
})

describe('Progreso en pestañas (entrega 11)', () => {
  it('empieza en Peso y grasa y no muestra la gráfica de calorías', async () => {
    pintar()
    expect(await screen.findByRole('tab', { name: 'Peso y grasa', selected: true })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Peso y tendencia' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Grasa corporal' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Calorías por día' })).not.toBeInTheDocument()
  })

  it('anotar grasa al pesarse: gráfica, masa grasa y lista', async () => {
    for (let i = 0; i < 5; i++) await registrarPeso(sumarDias(hoy, -4 + i), 80, undefined, 20 - i * 0.2)
    const u = userEvent.setup()
    pintar()
    expect(await screen.findByRole('img', { name: /^Grasa corporal: tendencia actual/ })).toBeInTheDocument()
    expect(screen.getByText(/masa grasa ≈ 15,4 kg · masa magra ≈ 64,6 kg/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Hoy: 80,0 kg/ })).toHaveTextContent('19,2 % grasa')
    // Cambiar la grasa de hoy desde la hoja
    await u.click(screen.getByRole('button', { name: '＋ Anotar' }))
    const hoja = await screen.findByRole('dialog')
    const grasa = within(hoja).getByLabelText('Grasa corporal en %')
    await u.clear(grasa)
    await u.type(grasa, '80')
    expect(within(hoja).getByText('Grasa entre 3 y 70 %')).toBeInTheDocument()
    expect(within(hoja).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    await u.clear(grasa)
    await u.type(grasa, '18,9')
    await u.click(within(hoja).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado: 80,0 kg · 18,9 % de grasa')).toBeInTheDocument()
    expect((await listarPesos()).at(-1)?.grasaPct).toBe(18.9)
  })

  it('pestaña Pasos: anotar los de hoy, objetivo y gráfica', async () => {
    await registrarPasos(sumarDias(hoy, -1), 10500)
    await registrarPasos(sumarDias(hoy, -2), 6000)
    const u = userEvent.setup()
    pintar()
    await u.click(await screen.findByRole('tab', { name: 'Pasos' }))
    expect(await screen.findByText('Aún no has anotado los pasos de hoy')).toBeInTheDocument()
    expect(screen.getByText('1 de 2')).toBeInTheDocument() // 10.500 ≥ 8.000; 6.000 no
    expect(screen.getByRole('img', { name: /^Pasos de los últimos 7 días/ })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '👟 Anotar' }))
    const hoja = await screen.findByRole('dialog')
    await u.type(within(hoja).getByLabelText('Pasos del día'), '7.250')
    await u.click(within(hoja).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Te faltan 750 para tu objetivo')).toBeInTheDocument()
    expect(await pasosDelDia(hoy)).toBe(7250)
    // Bajar el objetivo a 7000
    await u.click(screen.getByRole('button', { name: 'Cambiar objetivo' }))
    const obj = screen.getByLabelText('Objetivo de pasos al día')
    await u.clear(obj)
    await u.type(obj, '7000')
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/Objetivo cumplido/)).toBeInTheDocument()
    expect(await objetivoPasos()).toBe(7000)
  })

  it('pestaña Calorías conserva la gráfica de calorías', async () => {
    const u = userEvent.setup()
    pintar()
    await u.click(await screen.findByRole('tab', { name: 'Calorías' }))
    expect(await screen.findByRole('heading', { name: 'Calorías por día' })).toBeInTheDocument()
  })
})
