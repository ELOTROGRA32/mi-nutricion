// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { guardarObjetivoManual, objetivoVigente } from '../db/perfil'
import { listarRecetas } from '../db/recetas'
import { ProveedorAvisos } from '../ui/componentes'
import Importar from './Importar'

configure({ asyncUtilTimeout: 15000 })

afterEach(async () => {
  cleanup()
  await Promise.all([db.recetas.clear(), db.objetivos.clear(), db.ajustes.clear()])
  await db.alimentos.where('fuente').anyOf('receta', 'propio').delete()
})

const pegar = (texto: string) => fireEvent.change(screen.getByLabelText('Texto del archivo'), { target: { value: texto } })

describe('Pantalla Importar', () => {
  it('receta pegada con un ingrediente que no existe: se quita y se importa', async () => {
    const u = userEvent.setup()
    let cerrado = false
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => (cerrado = true)} />
      </ProveedorAvisos>,
    )
    pegar('---\ntipo: receta\nnombre: Arroz con aceite\nraciones: 2\n---\n## Ingredientes\n- Arroz: 160 g\n- Aceite de oliva: 10 g\n- Xqzwv: 5 g\n- Sal al gusto\n')
    await u.click(screen.getByRole('button', { name: 'Leer' }))
    const receta = await screen.findByRole('region', { name: 'Receta: Arroz con aceite' }, { timeout: 30000 })
    expect(screen.getByText('- Sal al gusto')).toBeInTheDocument()
    expect(within(receta).getByText(/1 ingrediente sin completar/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Completa la receta/ })).toBeDisabled()
    await u.click(within(receta).getByRole('button', { name: 'Quitar Xqzwv: 5 g' }))
    expect(within(receta).getByText(/Por ración/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Importar receta' }))
    await waitFor(() => expect(cerrado).toBe(true))
    const [r] = await listarRecetas()
    expect(r).toMatchObject({ nombre: 'Arroz con aceite', raciones: 2 })
    expect(r.ingredientes.map((i) => i.gramos)).toEqual([160, 10])
  }, 60000)

  it('objetivos: compara con el actual y crea una versión nueva', async () => {
    await guardarObjetivoManual({ kcal: 2000, proteina: 150, grasa: 60, carbohidratos: 215 })
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    pegar('---\ntipo: objetivos\nnombre: Dieta diciembre\n---\n- kcal: 2300\n- proteinas: 160 g\n- grasas: 70 g\n- carbohidratos: 250 g\n')
    await u.click(screen.getByRole('button', { name: 'Leer' }))
    expect(await screen.findByText('Objetivos: Dieta diciembre')).toBeInTheDocument()
    const fila = screen.getByRole('row', { name: /Energía/ })
    expect(fila).toHaveTextContent('2000 kcal')
    expect(fila).toHaveTextContent('2300 kcal')
    await u.click(screen.getByRole('button', { name: 'Usar este objetivo desde hoy' }))
    await waitFor(async () => expect(await objetivoVigente()).toMatchObject({ kcal: 2300, origen: 'importado' }))
  })

  it('plan: avisa de que llega en la fase 3', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    pegar('---\ntipo: plan\n---\n# Lunes\n')
    await u.click(screen.getByRole('button', { name: 'Leer' }))
    expect(screen.getByText(/fase 3/)).toBeInTheDocument()
  })
})
