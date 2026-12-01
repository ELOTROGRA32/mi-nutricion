// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { db } from '../db/db'
import { guardarObjetivoManual, guardarPerfil } from '../db/perfil'
import { registrarPeso } from '../db/peso'
import { ProveedorAvisos } from '../ui/componentes'
import Hoy from './Hoy'
import PantallaEntreno from './Entreno'

configure({ asyncUtilTimeout: 4000 })

const perfil = (modoEntreno: 'fijo' | 'entreno'): Perfil => ({
  sexo: 'H',
  fechaNacimiento: '1996-06-15',
  alturaCm: 180,
  pesoKg: 75,
  modoEntreno,
  nivelActividad: modoEntreno === 'fijo' ? 'ligero' : 'sentado',
  tipo: 'mantener',
  ritmoPctSemana: 0,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
})

afterEach(async () => {
  cleanup()
  await Promise.all([db.entrenos.clear(), db.objetivos.clear(), db.pesos.clear(), db.ajustes.clear(), db.entradas.clear()])
})

async function preparar(modo: 'fijo' | 'entreno') {
  const hoy = new Date()
  await guardarPerfil(perfil(modo), hoy)
  await guardarObjetivoManual({ kcal: 2200, proteina: 120, grasa: 73, carbohidratos: 265 }, hoy)
  await registrarPeso(aISO(hoy), 75)
}

const verHoy = (modo: 'fijo' | 'entreno') =>
  render(
    <ProveedorAvisos>
      <Hoy perfil={perfil(modo)} alAbrirPerfil={() => {}} alAnadir={() => {}} />
    </ProveedorAvisos>,
  )

describe('Entreno en Hoy (D16)', () => {
  it('un partido de 90 min propone 715 kcal prudentes y el objetivo pasa a 2915', async () => {
    await preparar('entreno')
    verHoy('entreno')
    const u = userEvent.setup()
    expect(await screen.findByText('de 2200 kcal')).toBeInTheDocument()
    await u.click(await screen.findByRole('button', { name: 'Añadir entreno' }))
    const hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
    expect(within(hoja).getByRole('radio', { name: /Partido de fútbol/ })).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(within(hoja).getByLabelText(/kcal quemadas/)).toHaveValue('715'))
    expect(within(hoja).getByText(/cuenta el 75 % de las 956 kcal calculadas/)).toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
    expect(await screen.findByText('de 2915 kcal')).toBeInTheDocument()
    expect(screen.getByText(/\+715 kcal añadidas a tu objetivo/)).toBeInTheDocument()
  })

  it('las kcal se pueden poner a mano y se puede volver a la estimación', async () => {
    await preparar('entreno')
    verHoy('entreno')
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Añadir entreno' }))
    const hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
    await u.click(within(hoja).getByRole('radio', { name: /Speediance/ }))
    const kcal = within(hoja).getByLabelText(/kcal quemadas/)
    await waitFor(() => expect(kcal).toHaveValue('105')) // (3,5 − 1) × 75 kg × 0,75 h = 140,6 netas → 75 % = 105
    await u.clear(kcal)
    await u.type(kcal, '250')
    expect(within(hoja).getByText(/Puesto a mano/)).toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: /Usar la estimación/ }))
    expect(kcal).toHaveValue('105')
    await u.clear(kcal)
    await u.type(kcal, '250')
    await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
    expect(await screen.findByText('de 2450 kcal')).toBeInTheDocument()
  })

  it('modo fijo: el entreno no cambia el objetivo', async () => {
    await preparar('fijo')
    verHoy('fijo')
    const u = userEvent.setup()
    expect(await screen.findByText('de 2200 kcal')).toBeInTheDocument()
    await u.click(await screen.findByRole('button', { name: 'Añadir entreno' }))
    await u.click(within(screen.getByRole('dialog', { name: 'Añadir entreno' })).getByRole('button', { name: 'Añadir entreno' }))
    expect(await screen.findByText(/informativo, modo fijo/)).toBeInTheDocument()
    expect(screen.getByText('de 2200 kcal')).toBeInTheDocument()
  })
})

describe('Pestaña Entreno', () => {
  it('solo ofrece las cuatro actividades y registra una carrera por velocidad', async () => {
    await preparar('entreno')
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <PantallaEntreno hoy={aISO(new Date())} modo="entreno" alAbrirPerfil={() => {}} />
      </ProveedorAvisos>,
    )
    for (const n of ['Partido de fútbol', 'Correr', 'Bici', 'Speediance']) expect(screen.getByRole('button', { name: new RegExp(n) })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Correr/ }))
    const hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
    const duracion = within(hoja).getByLabelText(/Duración/)
    await u.clear(duracion)
    await u.type(duracion, '60')
    await u.type(within(hoja).getByLabelText(/Distancia/), '10')
    expect(within(hoja).getByText(/km\/h: se calcula con tu velocidad/)).toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
    await waitFor(() => expect(document.body.textContent).toMatch(/60 min · 10 km · 6:00 min\/km/))
  })
})
