// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO } from '../core/fechas'
import { REPARTO_DEFECTO } from '../core/objetivos'
import { cargarBaseAlimentos } from '../db/alimentos'
import { db } from '../db/db'
import { entradasDelDia } from '../db/diario'
import { listarLotes } from '../db/lotes'
import { guardarReceta, ingredienteDe } from '../db/recetas'
import { ProveedorAvisos } from '../ui/componentes'
import Anadir from './Anadir'
import { EditorReceta } from './Recetas'

configure({ asyncUtilTimeout: 5000 })

afterEach(async () => {
  cleanup()
  await Promise.all([db.recetas.clear(), db.lotes.clear(), db.entradas.clear(), db.objetivos.clear(), db.ajustes.clear()])
  await db.alimentos.where('fuente').equals('receta').delete()
})

async function receta() {
  await cargarBaseAlimentos()
  const arroz = (await db.alimentos.where('fuente').equals('bedca').filter((a) => a.nombreNormalizado.startsWith('arroz')).first())!
  return guardarReceta({ nombre: 'Arroz de lote', ingredientes: [ingredienteDe(arroz, 500)], pesoFinalG: 1200, raciones: 4 })
}

describe('Cocinado en lote', () => {
  it('cocinar un lote desde la receta y registrar una ración desde Añadir', async () => {
    const r = await receta()
    const u = userEvent.setup()
    const hoy = aISO(new Date())
    const { unmount } = render(
      <ProveedorAvisos>
        <EditorReceta receta={r} alCerrar={() => {}} alGuardado={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(screen.getByRole('button', { name: '🍳 Cocinar un lote' }))
    const hoja = screen.getByRole('dialog', { name: 'Cocinar Arroz de lote' })
    const peso = within(hoja).getByLabelText(/Peso cocinado de esta tanda/)
    expect(peso).toHaveValue('1200')
    await u.clear(peso)
    await u.type(peso, '1600')
    await u.click(within(hoja).getByRole('button', { name: 'Guardar lote' }))
    await waitFor(async () => expect(await listarLotes(hoy)).toHaveLength(1))
    unmount()

    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="cena" fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(await screen.findByRole('button', { name: /Arroz de lote.*quedan 1600 g/ }))
    const porcion = screen.getByRole('dialog', { name: 'Arroz de lote' })
    await u.click(within(porcion).getByRole('button', { name: /1 ración ≈ 400 g/ }))
    expect(within(porcion).getByLabelText(/^Cantidad/)).toHaveValue('400')
    await u.click(within(porcion).getByRole('button', { name: 'Añadir a Cena' }))
    expect(await screen.findByRole('button', { name: /Arroz de lote.*quedan 1200 g/ })).toBeInTheDocument()
    const [e] = await entradasDelDia(hoy)
    expect(e.loteId).toBeDefined()
    expect(e.gramos).toBe(400)
  })
})
