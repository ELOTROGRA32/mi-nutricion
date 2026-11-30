// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import { REPARTO_DEFECTO } from '../core/objetivos'
import type { Perfil } from '../core/plan'
import { db, ahoraISO, type Alimento } from '../db/db'
import { anadirEntrada, entradasDelDia } from '../db/diario'
import { guardarPerfil } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Anadir from './Anadir'
import Hoy from './Hoy'

configure({ asyncUtilTimeout: 5000 })

const hoy = aISO(new Date())
const ayer = sumarDias(hoy, -1)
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
const t = ahoraISO()
const avena: Alimento = {
  id: 'test-avena',
  nombre: 'Avena de prueba',
  nombreNormalizado: 'avena de prueba',
  fuente: 'propio',
  base: '100g',
  nutrientes: { kcal: 370, proteina: 13, grasa: 7, carbohidratosDisponibles: 60, fibra: 10 },
  completitud: 5,
  creadoEn: t,
  actualizadoEn: t,
}
const leche: Alimento = { ...avena, id: 'test-leche', nombre: 'Leche de prueba', nombreNormalizado: 'leche de prueba', nutrientes: { kcal: 46, proteina: 3, grasa: 1.6, carbohidratosDisponibles: 4.7 } }

beforeAll(async () => {
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
  await db.alimentos.bulkPut([avena, leche])
})
afterEach(async () => {
  cleanup()
  await db.entradas.clear()
})

const pintarHoy = () =>
  render(
    <ProveedorAvisos>
      <Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />
    </ProveedorAvisos>,
  )
const anadir = (fecha: string, comidaId: string, a: Alimento, g: number) => anadirEntrada({ alimento: a, cantidad: g, unidad: 'g', comidaId, fecha, origen: 'busqueda' })

describe('Edición del diario (entrega 5)', () => {
  it('«Repetir de ayer» copia el desayuno de ayer y se puede deshacer', async () => {
    await anadir(ayer, 'desayuno', avena, 60)
    await anadir(ayer, 'desayuno', leche, 250)
    const u = userEvent.setup()
    pintarHoy()
    await u.click(await screen.findByRole('button', { name: 'Opciones de Desayuno' }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Repetir de ayer' }))
    expect(await screen.findByText('2 alimentos de ayer añadidos')).toBeInTheDocument()
    await screen.findByRole('button', { name: /^Avena de prueba, 60 g/ })
    expect(await entradasDelDia(hoy)).toHaveLength(2)
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    await vi_espera(async () => (await entradasDelDia(hoy)).length === 0)
  })

  it('seleccionar varios y eliminarlos', async () => {
    await anadir(hoy, 'comida', avena, 80)
    await anadir(hoy, 'comida', leche, 200)
    await anadir(hoy, 'cena', leche, 100)
    const u = userEvent.setup()
    pintarHoy()
    await u.click(await screen.findByRole('button', { name: 'Opciones de Comida' }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Seleccionar varios' }))
    await u.click(await screen.findByRole('checkbox', { name: /^Avena de prueba, 80 g/ }))
    await u.click(screen.getByRole('checkbox', { name: /^Leche de prueba, 200 g/ }))
    const barra = screen.getByRole('toolbar', { name: 'Acciones de la selección' })
    expect(within(barra).getByText('2 seleccionados')).toBeInTheDocument()
    await u.click(within(barra).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('2 alimentos eliminados')).toBeInTheDocument()
    const quedan = await entradasDelDia(hoy)
    expect(quedan).toHaveLength(1)
    expect(quedan[0].comidaId).toBe('cena')
  })

  it('vaciar el día pide confirmación y se puede deshacer', async () => {
    await anadir(hoy, 'desayuno', avena, 50)
    await anadir(hoy, 'cena', leche, 100)
    const u = userEvent.setup()
    pintarHoy()
    await u.click(await screen.findByRole('button', { name: 'Opciones del día' }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Vaciar día' }))
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, vaciar el día' }))
    expect(await screen.findByText('Día vaciado (2 alimentos)')).toBeInTheDocument()
    expect(await entradasDelDia(hoy)).toHaveLength(0)
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    await vi_espera(async () => (await entradasDelDia(hoy)).length === 2)
  })

  it('duplicar desde la hoja de edición', async () => {
    await anadir(hoy, 'merienda', avena, 40)
    const u = userEvent.setup()
    pintarHoy()
    await u.click(await screen.findByRole('button', { name: /^Avena de prueba, 40 g/ }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Duplicar' }))
    await screen.findByText('Duplicado: Avena de prueba')
    expect(await entradasDelDia(hoy)).toHaveLength(2)
  })

  it('registro rápido desde Añadir', async () => {
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <Anadir comidaInicial="comida" fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(await screen.findByRole('button', { name: '✎ Registro rápido' }))
    const hoja = await screen.findByRole('dialog')
    await u.type(within(hoja).getByLabelText('Nombre (opcional)'), 'Menú del día')
    await u.type(within(hoja).getByLabelText(/^Proteínas/), '40')
    await u.type(within(hoja).getByLabelText(/^Carbohidratos/), '90')
    await u.type(within(hoja).getByLabelText(/^Grasas/), '30')
    expect(within(hoja).getByText('≈ 790 kcal según los macros')).toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: 'Añadir a Comida' }))
    await screen.findByText(/Añadido a Comida · 790 kcal/)
    const [e] = await entradasDelDia(hoy)
    expect(e.tipo).toBe('manual')
    expect(e.nombre).toBe('Menú del día')
  })
})

async function vi_espera(cond: () => Promise<boolean>, ms = 3000) {
  const fin = Date.now() + ms
  while (Date.now() < fin) {
    if (await cond()) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('La condición no se cumplió a tiempo')
}
