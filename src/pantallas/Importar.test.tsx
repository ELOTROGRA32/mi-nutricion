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

  it('para tu chat: lo que no tomas y los días de partido van en las instrucciones; el resumen, sin datos personales', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    const campo = await screen.findByLabelText(/Alimentos que no tomas/)
    await u.type(campo, 'gambas, cilantro')
    await u.click(screen.getByRole('button', { name: 'Partido el sábado' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Partido el sábado' })).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByLabelText(/Alimentos que no tomas/)).toHaveValue('gambas, cilantro')
    // user-event pone un portapapeles de prueba.
    await waitFor(async () => {
      await u.click(screen.getByRole('button', { name: /Copiar instrucciones/ }))
      const t = await navigator.clipboard.readText()
      expect(t).toContain('No incluyas nunca: gambas, cilantro.')
      expect(t).toContain('Juego partido de fútbol: sábado')
    })
    await u.click(screen.getByRole('button', { name: /Copiar resumen/ }))
    const r = await navigator.clipboard.readText()
    expect(r).toMatch(/^Resumen de mis últimos 14 días/)
    expect(r).toContain('Lo que te pido:')
  }, 60000)

  it('plan vacío: error claro', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    pegar('---\ntipo: plan\n---\n# Lunes\n')
    await u.click(screen.getByRole('button', { name: 'Leer' }))
    expect(screen.getByText(/ninguna comida con alimentos/)).toBeInTheDocument()
  })

  it('plan del chat: elegir el inicio y la comida que no encaja, importar y deshacer', async () => {
    const u = userEvent.setup()
    let cerrado = false
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => (cerrado = true)} />
      </ProveedorAvisos>,
    )
    pegar(
      '---\ntipo: plan\nnombre: Prueba\n---\n# Día 1 · 1500 kcal\n## Desayuno · 300 kcal · P 12 g · C 45 g · G 7 g\n- Copos de avena: 60 g\n- Leche semidesnatada: 200 ml\n## Post-entreno\n- Plátano: 120 g\n# Día 2\n## Cena\n- Merluza: 200 g\n',
    )
    await u.click(screen.getByRole('button', { name: 'Leer' }))
    const dia1 = await screen.findByRole('region', { name: 'Día: Día 1' }, { timeout: 30000 })
    expect(screen.getByRole('heading', { name: 'Plan: Prueba' })).toBeInTheDocument()
    expect(within(dia1).getByText(/no es ninguna de tus comidas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Completa lo marcado para importar' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Día de inicio del plan'), { target: { value: '2027-01-04' } })
    await u.selectOptions(within(dia1).getByLabelText('Comida de destino para Post-entreno del Día 1'), 'merienda')
    await u.click(screen.getByRole('button', { name: 'Importar plan (2 días)' }))
    await waitFor(() => expect(cerrado).toBe(true))
    const es = await db.entradas.where('fecha').between('2027-01-04', '2027-01-05', true, true).toArray()
    expect(es.map((e) => [e.fecha, e.comidaId, e.estado]).sort()).toEqual([
      ['2027-01-04', 'desayuno', 'planificada'],
      ['2027-01-04', 'desayuno', 'planificada'],
      ['2027-01-04', 'merienda', 'planificada'],
      ['2027-01-05', 'cena', 'planificada'],
    ])
    // Deshacer desde el aviso.
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(async () => expect((await db.entradas.where('fecha').between('2027-01-04', '2027-01-05', true, true).toArray()).every((e) => e.borradoEn)).toBe(true))
    await db.entradas.clear()
  })
})
