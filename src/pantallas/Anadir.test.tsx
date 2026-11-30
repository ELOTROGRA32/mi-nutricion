// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { aISO } from '../core/fechas'
import { REPARTO_DEFECTO } from '../core/objetivos'
import type { Perfil } from '../core/plan'
import { comidaPorHora } from '../core/reasignacion'
import { cargarBaseAlimentos } from '../db/alimentos'
import { db } from '../db/db'
import { entradasDelDia } from '../db/diario'
import { guardarPerfil } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Anadir from './Anadir'
import Hoy from './Hoy'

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
  await cargarBaseAlimentos()
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
})
// Con muchas pruebas en paralelo la búsqueda puede tardar más de 1 s.
configure({ asyncUtilTimeout: 5000 })

afterEach(async () => {
  cleanup()
  await db.entradas.clear()
  await db.usos.clear()
})

describe('Comida según la hora (RN-42)', () => {
  it('franjas por defecto', () => {
    expect(comidaPorHora(8 * 60)).toBe('desayuno')
    expect(comidaPorHora(14 * 60)).toBe('comida')
    expect(comidaPorHora(18 * 60)).toBe('merienda')
    expect(comidaPorHora(22 * 60)).toBe('cena')
    expect(comidaPorHora(1 * 60)).toBe('cena') // de madrugada sigue siendo la cena
  })
})

describe('Añadir buscando (flujo F-03)', () => {
  it('buscar → ficha → referencia → añadir; se queda en la lista', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="desayuno" fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    const buscador = await screen.findByPlaceholderText('Buscar alimento…')
    await u.type(buscador, 'pan integral')
    await u.click(await screen.findByRole('button', { name: /^Pan integral, \d/ }))
    // Ficha: referencia orientativa "1 rebanada ≈ 30 g"
    await u.click(await screen.findByRole('button', { name: /1 rebanada ≈ 30/ }))
    expect(screen.getByLabelText('Cantidad')).toHaveValue('30')
    await u.click(screen.getByRole('button', { name: /^Añadir 30 g a Desayuno/ }))
    // Vuelve a los resultados con el aviso y la búsqueda intacta
    expect(await screen.findByText(/Añadido a Desayuno/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Buscar alimento…')).toHaveValue('pan integral')
    const e = await entradasDelDia(hoy)
    expect(e).toHaveLength(1)
    expect(e[0].gramos).toBe(30)
    expect(e[0].comidaId).toBe('desayuno')
  })
})

describe('Borrar y editar en Hoy', () => {
  async function conUnaEntrada() {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="cena" fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    await u.type(await screen.findByPlaceholderText('Buscar alimento…'), 'arroz hervido')
    await u.click(await screen.findByRole('button', { name: /^Arroz, hervido/ }))
    const cantidad = await screen.findByLabelText('Cantidad')
    await u.clear(cantidad)
    await u.type(cantidad, '150')
    await u.click(screen.getByRole('button', { name: /^Añadir 150 g a Cena/ }))
    await screen.findByText(/Añadido a Cena/)
    cleanup()
    render(
      <ProveedorAvisos>
        <Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    return u
  }

  it('eliminar desde la hoja de edición y deshacer', async () => {
    const u = await conUnaEntrada()
    await u.click(await screen.findByRole('button', { name: /^Arroz, hervido, 150 g/ }))
    const hoja = await screen.findByRole('dialog')
    await u.click(within(hoja).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText(/Eliminado: Arroz, hervido/)).toBeInTheDocument()
    await screen.findByText('te quedan')
    expect(await entradasDelDia(hoy)).toHaveLength(0)
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    await screen.findByRole('button', { name: /^Arroz, hervido, 150 g/ })
    expect(await entradasDelDia(hoy)).toHaveLength(1)
  })

  it('editar los gramos y mover de comida', async () => {
    const u = await conUnaEntrada()
    await u.click(await screen.findByRole('button', { name: /^Arroz, hervido, 150 g/ }))
    const hoja = await screen.findByRole('dialog')
    const c = within(hoja).getByLabelText('Cantidad')
    await u.clear(c)
    await u.type(c, '200')
    await u.click(within(hoja).getByRole('radio', { name: 'Comida' }))
    await u.click(within(hoja).getByRole('button', { name: 'Guardar' }))
    await screen.findByText('Cambios guardados')
    const [e] = await entradasDelDia(hoy)
    expect(e.gramos).toBe(200)
    expect(e.comidaId).toBe('comida')
  })
})

describe('Crear un alimento que no existe (adelanto entrega 6)', () => {
  it('sin resultados → crear con la etiqueta → ficha → añadir', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="desayuno" fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    await u.type(await screen.findByPlaceholderText('Buscar alimento…'), 'zumoqwerty')
    await u.click(await screen.findByRole('button', { name: 'Crear «zumoqwerty»' }))
    // Formulario con el nombre ya relleno
    expect(screen.getByDisplayValue('zumoqwerty')).toBeInTheDocument()
    await u.click(screen.getByRole('radio', { name: '100 ml' }))
    const numero = (etiqueta: RegExp) => screen.getByLabelText(etiqueta) as HTMLInputElement
    await u.type(numero(/Valor energético/), '45')
    await u.type(numero(/^Grasas/), '0')
    await u.type(numero(/^Hidratos de carbono/), '10,5')
    await u.type(numero(/^Proteínas/), '0,5')
    await u.click(screen.getByRole('button', { name: 'Guardar y elegir cantidad' }))
    // Se abre la ficha del alimento nuevo, en ml
    expect(await screen.findByRole('heading', { name: 'zumoqwerty' })).toBeInTheDocument()
    const cantidad = screen.getByLabelText('Cantidad')
    await u.clear(cantidad)
    await u.type(cantidad, '200')
    await u.click(screen.getByRole('button', { name: /^Añadir 200 ml a Desayuno/ }))
    await screen.findByText(/Añadido a Desayuno · 90 kcal/)
    const [e] = await entradasDelDia(hoy)
    expect(e.unidad).toBe('ml')
    expect(e.nutrientes.kcal).toBeCloseTo(90, 9)
  })
})
