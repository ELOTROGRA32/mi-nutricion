// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aISO } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { cargarBaseAlimentos } from '../db/alimentos'
import { db } from '../db/db'
import { crearEjemplo } from '../db/diario'
import { guardarPerfil, guardarReasignacion } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Hoy from './Hoy'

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

// Con muchas pruebas en paralelo la búsqueda puede tardar más de 1 s.
configure({ asyncUtilTimeout: 5000 })

afterEach(async () => {
  cleanup()
  await db.entradas.clear()
})

async function preparar() {
  await cargarBaseAlimentos()
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00')) // objetivo vigente desde 2020 → cubre hoy
  await crearEjemplo(aISO(new Date()))
}

describe('Pantalla Hoy (flujo de la entrega 3)', () => {
  it('muestra totales, restantes, las 4 comidas y la reasignación', async () => {
    await preparar()
    await guardarReasignacion({ activa: true, modo: 'proporcional' })
    render(
      <ProveedorAvisos>
        <Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('te quedan')).toBeInTheDocument()
    for (const c of ['Desayuno', 'Comida', 'Merienda', 'Cena']) expect(screen.getByRole('heading', { name: c })).toBeInTheDocument()
    // El desayuno de ejemplo es pequeño y ya hay comida registrada → el desayuno se da por terminado y lo que sobra sube a las siguientes.
    expect(screen.getAllByText(/Objetivo ajustado ↑/).length).toBeGreaterThan(0)
    expect(screen.getByText(/^Leche/)).toBeInTheDocument()
  })

  it('sin reasignación no hay objetivos ajustados', async () => {
    await preparar()
    await guardarReasignacion({ activa: false, modo: 'proporcional' })
    render(<Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />)
    await screen.findByText('te quedan')
    expect(screen.queryByText(/Objetivo ajustado/)).toBeNull()
  })

  it('cambiar de día desde la tira y volver a hoy', async () => {
    await preparar()
    const u = userEvent.setup()
    const alAnadir = vi.fn()
    render(<Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={alAnadir} />)
    await screen.findByText('te quedan')
    await u.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(await screen.findByRole('button', { name: 'Ir a hoy' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Ir a hoy' }))
    expect(await screen.findByText(/^Hoy/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Añadir a Cena' }))
    expect(alAnadir).toHaveBeenCalledWith('cena', aISO(new Date()))
  })
})
