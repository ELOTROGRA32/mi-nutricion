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

configure({ asyncUtilTimeout: 5000 })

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

async function registrarPartido() {
  const u = userEvent.setup()
  await u.click(await screen.findByRole('button', { name: 'Añadir entreno' }))
  const hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
  await u.click(within(hoja).getByRole('radio', { name: 'Partido' }))
  expect(within(hoja).getByText('956 kcal')).toBeInTheDocument()
  await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
}

describe('Entreno en Hoy (ENT-03, ENT-04)', () => {
  it('modo «según entrenamiento»: un partido de 90 min sube el objetivo a 2917 kcal', async () => {
    await preparar('entreno')
    render(
      <ProveedorAvisos>
        <Hoy perfil={perfil('entreno')} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('de 2200 kcal')).toBeInTheDocument()
    await registrarPartido()
    expect(await screen.findByText('de 2917 kcal')).toBeInTheDocument()
    expect(screen.getByText(/Incluye \+717 kcal por tu entreno/)).toBeInTheDocument()
    expect(screen.getAllByText(/Fútbol · partido/).length).toBeGreaterThan(0)
  })

  it('modo fijo: el partido no cambia el objetivo', async () => {
    await preparar('fijo')
    render(
      <ProveedorAvisos>
        <Hoy perfil={perfil('fijo')} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('de 2200 kcal')).toBeInTheDocument()
    await registrarPartido()
    expect(await screen.findByText(/informativo, modo fijo/)).toBeInTheDocument()
    expect(screen.getByText('de 2200 kcal')).toBeInTheDocument()
  })
})

describe('Pestaña Entreno', () => {
  it('registrar una carrera con distancia calcula por velocidad y aparece en la semana', async () => {
    await preparar('entreno')
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <PantallaEntreno hoy={aISO(new Date())} modo="entreno" alAbrirPerfil={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(screen.getByRole('button', { name: '🏃 Cardio' }))
    const hoja = screen.getByRole('dialog', { name: 'Añadir entreno' })
    const duracion = within(hoja).getByLabelText(/Duración/)
    await u.clear(duracion)
    await u.type(duracion, '60')
    await u.type(within(hoja).getByLabelText(/Distancia/), '10')
    expect(within(hoja).getByText(/km\/h: el gasto se calcula con tu velocidad/)).toBeInTheDocument()
    expect(within(hoja).queryByRole('radio', { name: 'Moderada' })).not.toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: 'Añadir entreno' }))
    await waitFor(() => expect(document.body.textContent).toMatch(/60 min · 10 km · 6:00 min\/km/), { timeout: 2500 })
  })
})
