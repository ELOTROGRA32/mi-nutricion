// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO } from '../core/fechas'
import { REPARTO_DEFECTO } from '../core/objetivos'
import { db } from '../db/db'
import { entradasDelDia } from '../db/diario'
import { ProveedorAvisos } from '../ui/componentes'
import Anadir from './Anadir'

configure({ asyncUtilTimeout: 15000 })
const hoy = aISO(new Date())

afterEach(async () => {
  cleanup()
  await db.entradas.clear()
})

describe('Registro por texto (IMP-05)', () => {
  it('escribir, revisar, completar lo que falta y añadir', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="comida" fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(await screen.findByRole('button', { name: '🎙 Dictar o escribir' }))
    await u.type(screen.getByLabelText('Lo que has comido'), '200 g de pollo, una cucharada de aceite y ensalada xqzwv')
    await u.click(screen.getByRole('button', { name: 'Interpretar' }))

    expect(await screen.findByText('Revisa y confirma')).toBeInTheDocument()
    expect(screen.getByLabelText('Alimento para 200 g de pollo')).toHaveDisplayValue('Pollo, pechuga, plancha')
    expect(screen.getByLabelText('Cantidad de una cucharada de aceite')).toHaveValue('10')
    expect(screen.getByText('1 sin completar: elige el alimento o indica la cantidad, o quítalo.')).toBeInTheDocument()
    const anadir = screen.getByRole('button', { name: /^Añadir 2 a Comida/ })
    expect(anadir).toBeDisabled()

    // Corregir el no encontrado buscando otro nombre e indicando la cantidad
    const fila = screen.getByRole('region', { name: 'Elemento: ensalada xqzwv' })
    const buscar = within(fila).getByLabelText('Buscar otro alimento para ensalada xqzwv')
    await u.clear(buscar)
    await u.type(buscar, 'tomate')
    await u.click(within(fila).getByRole('button', { name: 'Buscar' }))
    await within(fila).findByLabelText('Alimento para ensalada xqzwv')
    await u.type(within(fila).getByLabelText('Cantidad de ensalada xqzwv'), '150')

    await u.click(await screen.findByRole('button', { name: /^Añadir 3 a Comida/ }))
    await screen.findByText(/3 alimentos añadidos a Comida/)
    const entradas = await entradasDelDia(hoy)
    expect(entradas.map((e) => e.gramos).sort((a, b) => a - b)).toEqual([10, 150, 200])
    expect(entradas.every((e) => e.origen === 'texto')).toBe(true)
  }, 60000)
})
