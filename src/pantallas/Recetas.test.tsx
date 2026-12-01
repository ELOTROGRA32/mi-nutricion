// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { cargarBaseAlimentos } from '../db/alimentos'
import { db } from '../db/db'
import { guardarObjetivoManual, guardarPerfil, guardarReasignacion } from '../db/perfil'
import { guardarReceta, ingredienteDe, listarRecetas } from '../db/recetas'
import { ProveedorAvisos } from '../ui/componentes'
import Anadir from './Anadir'
import { EditorReceta } from './Recetas'
import { REPARTO_DEFECTO } from '../core/objetivos'

configure({ asyncUtilTimeout: 5000 })

afterEach(async () => {
  cleanup()
  await Promise.all([db.recetas.clear(), db.entradas.clear(), db.objetivos.clear(), db.ajustes.clear()])
  await db.alimentos.where('fuente').equals('receta').delete()
})

describe('Editor de recetas', () => {
  it('crear una receta con dos ingredientes y peso final calcula los nutrientes en vivo', async () => {
    await cargarBaseAlimentos()
    const u = userEvent.setup()
    let guardada = ''
    render(
      <ProveedorAvisos>
        <EditorReceta alCerrar={() => {}} alGuardado={(r) => (guardada = r.nombre)} />
      </ProveedorAvisos>,
    )
    await u.type(screen.getByPlaceholderText(/Lentejas con verduras/), 'Arroz con aceite')
    for (const [q, g] of [
      ['arroz', '100'],
      ['aceite de oliva', '10'],
    ]) {
      await u.click(screen.getByRole('button', { name: '＋ Añadir' }))
      const hoja = screen.getByRole('dialog', { name: 'Añadir ingrediente' })
      await u.type(within(hoja).getByLabelText('Buscar ingrediente'), q)
      const primero = (await within(hoja).findAllByRole('button', { name: /kcal\/100 g/ }))[0]
      await u.click(primero)
      const cant = within(screen.getByRole('dialog')).getByLabelText(/Cantidad en crudo/)
      await u.clear(cant)
      await u.type(cant, g)
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Añadir a la receta' }))
    }
    expect(screen.getAllByLabelText(/Cantidad de/)).toHaveLength(2)
    await u.type(screen.getByLabelText(/Peso final cocinado/), '300')
    expect(screen.getByText(/Total \(300 g\)/)).toBeInTheDocument()
    expect(screen.getByText('Por 100 g')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Crear receta' }))
    await waitFor(() => expect(guardada).toBe('Arroz con aceite'))
    const [r] = await listarRecetas()
    expect(r.pesoFinalG).toBe(300)
    expect(r.ingredientes.map((i) => i.gramos)).toEqual([100, 10])
  }, 30000)

  it('sin nombre ni ingredientes no se guarda y avisa', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <EditorReceta alCerrar={() => {}} alGuardado={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(screen.getByRole('button', { name: 'Crear receta' }))
    expect(screen.getByText('Ponle un nombre')).toBeInTheDocument()
    expect(screen.getByText('Añade al menos un ingrediente')).toBeInTheDocument()
    expect(await listarRecetas()).toHaveLength(0)
  })
})

describe('Añadir una receta', () => {
  it('la ficha propone la ración y los gramos que encajan en lo que queda de la comida', async () => {
    await cargarBaseAlimentos()
    const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'mantener', ritmoPctSemana: 0, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }
    await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
    await guardarObjetivoManual({ kcal: 2000, proteina: 150, grasa: 60, carbohidratos: 215 }, new Date('2020-01-01T12:00:00'))
    await guardarReasignacion({ activa: false, modo: 'proporcional' })
    const arroz = (await db.alimentos.where('fuente').equals('bedca').filter((a) => a.nombreNormalizado.startsWith('arroz')).first())!
    await guardarReceta({ nombre: 'Arroz de prueba', ingredientes: [ingredienteDe(arroz, 400)], pesoFinalG: 1000, raciones: 4 })
    const u = userEvent.setup()
    const fecha = '2099-01-01' // día futuro: la comida tiene todo su objetivo (700 kcal)
    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="comida" fecha={fecha} hoy={aISO(new Date())} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(screen.getByRole('button', { name: '🍲 Recetas' }))
    await u.click(await screen.findByRole('button', { name: /Arroz de prueba/ }))
    expect(await screen.findByRole('button', { name: /1 ración ≈ 250 g/ })).toBeInTheDocument()
    const sugerida = await screen.findByRole('button', { name: /Encaja en Comida/ })
    await u.click(sugerida)
    const g = Number((sugerida.textContent ?? '').match(/(\d+) g/)![1])
    expect(screen.getByLabelText('Cantidad')).toHaveValue(String(g))
    expect(g).toBeGreaterThanOrEqual(125)
    expect(g).toBeLessThanOrEqual(500)
  })
})
