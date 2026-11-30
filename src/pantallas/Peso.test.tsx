// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { db } from '../db/db'
import { listarPesos, registrarPeso } from '../db/peso'
import { guardarPerfil } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Hoy from './Hoy'
import Progreso from './Progreso'

configure({ asyncUtilTimeout: 5000 })
const hoy = aISO(new Date())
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

beforeAll(async () => {
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
})
afterEach(async () => {
  cleanup()
  await db.pesos.clear()
})

describe('Peso y tendencia (entrega 9)', () => {
  it('pesarse desde Hoy en 2 toques y deshacer', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('Aún no te has pesado hoy')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '⚖️ Pesarme' }))
    const hoja = await screen.findByRole('dialog')
    const campo = within(hoja).getByLabelText('Peso en kg')
    await u.clear(campo)
    await u.type(campo, '78,4')
    await u.click(within(hoja).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('78,4 kg · tendencia 78,4 kg')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByText('Aún no te has pesado hoy')).toBeInTheDocument()
  })

  it('Progreso: tendencia, gráfica, cambio semanal y corregir un pesaje', async () => {
    for (let i = 0; i < 10; i++) await registrarPeso(sumarDias(hoy, -9 + i), 80 - i * 0.1)
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Progreso perfil={perfil} hoy={hoy} alAbrirPerfil={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByRole('img', { name: /^Peso: tendencia actual/ })).toBeInTheDocument()
    expect(screen.getByText('en 7 días')).toBeInTheDocument()
    expect(screen.getByText(/^−0,\d\d kg$/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Grasa corporal' })).toBeInTheDocument()

    await u.click(screen.getByRole('button', { name: /^Hoy: 79,1 kg/ }))
    const hoja = await screen.findByRole('dialog')
    const campo = within(hoja).getByLabelText('Peso en kg')
    expect(campo).toHaveValue('79,1')
    await u.clear(campo)
    await u.type(campo, '79,5')
    await u.click(within(hoja).getByRole('button', { name: 'Guardar' }))
    await screen.findByRole('button', { name: /^Hoy: 79,5 kg/ })
    expect((await listarPesos()).find((p) => p.fecha === hoy)!.kg).toBe(79.5)
  })
})
