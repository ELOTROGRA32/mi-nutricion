// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import { REPARTO_DEFECTO } from '../core/objetivos'
import { cargarBaseAlimentos } from '../db/alimentos'
import { db, type Alimento, type Entrada } from '../db/db'
import { anadirEntrada } from '../db/diario'
import { ProveedorAvisos } from '../ui/componentes'
import { HojaEditarEntrada } from './EntradaDiario'

configure({ asyncUtilTimeout: 15000 })

beforeAll(async () => {
  await cargarBaseAlimentos()
}, 30000)

afterEach(async () => {
  cleanup()
  await db.entradas.clear()
})

const pechuga = async () => (await db.alimentos.where('nombreNormalizado').startsWith('pollo pechuga').first()) as Alimento
const hoja = (e: Entrada) =>
  render(
    <ProveedorAvisos>
      <HojaEditarEntrada e={e} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
    </ProveedorAvisos>,
  )

describe('Sustituciones (P-17)', () => {
  it('planificado: «Cambiar» lo sustituye por una alternativa y se puede deshacer', async () => {
    const a = await pechuga()
    const e = await anadirEntrada({ alimento: a, cantidad: 150, unidad: 'g', comidaId: 'comida', fecha: '2027-05-03', origen: 'plan', plan: true })
    const u = userEvent.setup()
    hoja(e)
    await u.click(screen.getByRole('button', { name: '🔄 Cambiar por otro alimento' }))
    const lista = await screen.findByRole('list', { name: 'Alternativas' })
    expect(screen.getByText(/Con la misma proteína/)).toBeInTheDocument()
    const botones = within(lista).getAllByRole('button', { name: /^Cambiar por / })
    expect(botones.length).toBeGreaterThanOrEqual(3)
    const nombre = botones[0].getAttribute('aria-label')!.replace('Cambiar por ', '')
    await u.click(botones[0])
    expect(await screen.findByText(`Cambiado por ${nombre}`)).toBeInTheDocument()
    expect(await db.entradas.get(e.id)).toMatchObject({ nombre, estado: 'planificada', comidaId: 'comida' })
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(async () => expect((await db.entradas.get(e.id))?.nombre).toBe(a.nombre))
  })

  it('ya comido: no cambia el pasado; propone para la próxima vez y lo planifica mañana', async () => {
    const a = await pechuga()
    const e = await anadirEntrada({ alimento: a, cantidad: 150, unidad: 'g', comidaId: 'cena', fecha: aISO(new Date()), origen: 'buscador' })
    const u = userEvent.setup()
    hoja(e)
    await u.click(screen.getByRole('button', { name: '🔄 Alternativas para la próxima vez' }))
    expect(await screen.findByText(/Ya lo comiste: eso no cambia/)).toBeInTheDocument()
    const [primero] = within(await screen.findByRole('list', { name: 'Alternativas' })).getAllByRole('button', { name: /^Planificar mañana / })
    await u.click(primero)
    expect(await screen.findByText(/Planificado para mañana:/)).toBeInTheDocument()
    expect(await db.entradas.get(e.id)).toEqual(e)
    const manana = await db.entradas.where('fecha').equals(sumarDias(aISO(new Date()), 1)).toArray()
    expect(manana).toHaveLength(1)
    expect(manana[0]).toMatchObject({ estado: 'planificada', comidaId: 'cena' })
  })
})
