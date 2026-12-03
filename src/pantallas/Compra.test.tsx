// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { sumarDias } from '../core/fechas'
import { cargarBaseAlimentos } from '../db/alimentos'
import { leerEstadoLista } from '../db/compra'
import { db, type Alimento } from '../db/db'
import { anadirEntrada } from '../db/diario'
import { ProveedorAvisos } from '../ui/componentes'
import Compra from './Compra'
import Importar from './Importar'

configure({ asyncUtilTimeout: 15000 })
const HOY = '2027-04-05' // lunes

beforeAll(async () => {
  await cargarBaseAlimentos()
}, 30000)

afterEach(async () => {
  cleanup()
  await db.entradas.clear()
  await db.ajustes.where('clave').equals('compra').delete()
})

const primero = async (prefijo: string) => (await db.alimentos.where('nombreNormalizado').startsWith(prefijo).first()) as Alimento

describe('Pantalla Lista de la compra', () => {
  it('sale del plan por secciones; marcar, «ya lo tengo», añadir suelto; se actualiza sola', async () => {
    const platano = await primero('platano')
    const merluza = await primero('merluza')
    for (const f of [HOY, sumarDias(HOY, 1)]) await anadirEntrada({ alimento: platano, cantidad: 120, unidad: 'g', comidaId: 'desayuno', fecha: f, origen: 'plan', plan: true })
    await anadirEntrada({ alimento: merluza, cantidad: 200, unidad: 'g', comidaId: 'cena', fecha: HOY, origen: 'plan', plan: true })
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Compra hoy={HOY} alCerrar={() => {}} alImportar={() => {}} />
      </ProveedorAvisos>,
    )
    const fruteria = await screen.findByRole('region', { name: 'Sección Frutería' })
    expect(within(fruteria).getByText('· 240 g')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Sección Pescadería' })).toHaveTextContent('200 g')
    expect(screen.getByText(/2 por comprar/)).toBeInTheDocument()

    await u.click(within(fruteria).getByRole('checkbox', { name: `Comprado: ${platano.nombre}` }))
    await waitFor(() => expect(screen.getByText(/1 por comprar/)).toBeInTheDocument())
    await u.click(screen.getByRole('button', { name: `Ya lo tengo: ${merluza.nombre}` }))
    await waitFor(() => expect(screen.getByText(/Todo comprado/)).toBeInTheDocument())

    // Cambia el plan: un plátano más → vuelve con lo que falta.
    await anadirEntrada({ alimento: platano, cantidad: 120, unidad: 'g', comidaId: 'merienda', fecha: HOY, origen: 'plan', plan: true })
    expect(await screen.findByText(/faltan 120 g/)).toBeInTheDocument()
    expect(screen.getByText(/1 por comprar/)).toBeInTheDocument()

    await u.type(screen.getByLabelText('Qué añadir'), 'Papel de cocina')
    await u.type(screen.getByLabelText('Cantidad (opcional)'), '2 rollos')
    await u.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('region', { name: 'Sección Otros' })).toHaveTextContent('Papel de cocina · 2 rollos')

    // Rango: la semana que viene no tiene plan.
    await u.click(screen.getByRole('button', { name: 'La semana que viene' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sección Frutería' })).not.toBeInTheDocument())
    expect(await leerEstadoLista()).toMatchObject({ desde: '2027-04-12', hasta: '2027-04-18' })
  })

  it('importar una lista .md la añade a la lista de la compra', async () => {
    const u = userEvent.setup()
    let vista = ''
    render(
      <ProveedorAvisos>
        <Importar alCerrar={() => (vista = 'cerrado')} alListaImportada={() => (vista = 'compra')} />
      </ProveedorAvisos>,
    )
    fireEvent.change(screen.getByLabelText('Texto del archivo'), { target: { value: '---\ntipo: lista\nnombre: Compra\n---\n## Frutería\n- Plátanos: 1,2 kg\n- Xqzw raro\n## Droguería\n- [x] Lavavajillas: 1 botella\n' } })
    await u.click(screen.getByRole('button', { name: 'Leer' }))
    expect(await screen.findByText('Lista: Compra')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Quitar Xqzw raro' }))
    await u.click(screen.getByRole('button', { name: 'Añadir 2 a la lista de la compra' }))
    await waitFor(() => expect(vista).toBe('compra'))
    const e = await leerEstadoLista()
    expect(e.sueltos.map((s) => [s.seccion, s.nombre, s.cantidad, s.estado])).toEqual([
      ['Frutería', 'Plátanos', '1200 g', undefined],
      ['Droguería', 'Lavavajillas', '1 botella', 'comprado'],
    ])
  })
})
