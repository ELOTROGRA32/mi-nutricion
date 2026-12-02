// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { aISO, deISO, sumarDias } from '../core/fechas'
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
import { REPARTO_DEFECTO } from '../core/objetivos'
import type { Perfil } from '../core/plan'
import { ahoraISO, db, type Alimento } from '../db/db'
import { anadirEntrada, entradasDelDia } from '../db/diario'
import { listarFavoritos, listarHabituales } from '../db/habitual'
import { guardarPerfil } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Anadir from './Anadir'
import Hoy from './Hoy'

configure({ asyncUtilTimeout: 5000 })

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
const t = ahoraISO()
const yogur: Alimento = {
  id: 'test-yogur',
  nombre: 'Yogur de prueba',
  nombreNormalizado: 'yogur de prueba',
  fuente: 'propio',
  base: '100g',
  nutrientes: { kcal: 60, proteina: 4, grasa: 3, carbohidratosDisponibles: 4.5 },
  completitud: 4,
  creadoEn: t,
  actualizadoEn: t,
}

beforeAll(async () => {
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
  await db.alimentos.put(yogur)
})
afterEach(async () => {
  cleanup()
  await Promise.all([db.entradas.clear(), db.usos.clear(), db.favoritos.clear(), db.habituales.clear()])
})

const pintarAnadir = (comida = 'merienda') =>
  render(
    <ProveedorAvisos>
      <Anadir comidaInicial={comida} fecha={hoy} hoy={hoy} reparto={REPARTO_DEFECTO} alCerrar={() => {}} />
    </ProveedorAvisos>,
  )

describe('Lo habitual en 2 toques (entrega 7)', () => {
  it('recientes: se añade con la cantidad habitual en un toque', async () => {
    for (const g of [125, 125, 150]) await anadirEntrada({ alimento: yogur, cantidad: g, unidad: 'g', comidaId: 'merienda', fecha: '2026-01-01', origen: 'busqueda' })
    const u = userEvent.setup()
    pintarAnadir()
    expect(await screen.findByText('Recientes')).toBeInTheDocument()
    await u.click(await screen.findByRole('button', { name: 'Añadir Yogur de prueba, 125 g' }))
    await screen.findByText(/Añadido a Merienda · Yogur de prueba · 75 kcal/)
    const [e] = await entradasDelDia(hoy)
    expect(e.gramos).toBe(125)
  })

  it('♡ en la ficha guarda el favorito con la cantidad elegida', async () => {
    const u = userEvent.setup()
    pintarAnadir()
    await u.type(await screen.findByPlaceholderText('Buscar alimento…'), 'yogur de prueba')
    await u.click(await screen.findByRole('button', { name: /^Yogur de prueba, 60 kcal/ }))
    const cantidad = await screen.findByLabelText('Cantidad')
    await u.clear(cantidad)
    await u.type(cantidad, '200')
    await u.click(screen.getByRole('button', { name: 'Añadir a favoritos' }))
    expect(await screen.findByRole('button', { name: 'Quitar de favoritos' })).toHaveAttribute('aria-pressed', 'true')
    const [f] = await listarFavoritos()
    expect(f.cantidad).toBe(200)
  })

  it('guardar una comida como habitual y añadirla entera desde Añadir', async () => {
    await anadirEntrada({ alimento: yogur, cantidad: 125, unidad: 'g', comidaId: 'desayuno', fecha: hoy, origen: 'busqueda' })
    const u = userEvent.setup()
    const r = render(
      <ProveedorAvisos>
        <Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    await u.click(await screen.findByRole('button', { name: 'Opciones de Desayuno' }))
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Guardar como comida habitual' }))
    const hoja = await screen.findByRole('dialog')
    const nombre = within(hoja).getByLabelText('Nombre')
    expect(nombre).toHaveValue('Mi desayuno')
    await u.click(within(hoja).getByRole('button', { name: 'Guardar' }))
    await screen.findByText('Guardada: Mi desayuno')
    expect(await listarHabituales()).toHaveLength(1)
    r.unmount()

    pintarAnadir('desayuno')
    await u.click(await screen.findByRole('button', { name: 'Añadir Mi desayuno' }))
    await screen.findByText(/Añadido a Desayuno · Mi desayuno/)
    expect(await entradasDelDia(hoy)).toHaveLength(2)
  })
})

describe('Más rápido (entrega 10)', () => {
  it('«Sueles tomar los …» y la propuesta de guardar una comida que repites', async () => {
    const pan: Alimento = { ...yogur, id: 'test-pan', nombre: 'Pan de prueba', nombreNormalizado: 'pan de prueba' }
    await db.alimentos.put(pan)
    for (const d of [-7, -14, -21]) {
      const f = sumarDias(hoy, d)
      await anadirEntrada({ alimento: yogur, cantidad: 125, unidad: 'g', comidaId: 'desayuno', fecha: f, origen: 'busqueda' })
      await anadirEntrada({ alimento: pan, cantidad: 40, unidad: 'g', comidaId: 'desayuno', fecha: f, origen: 'busqueda' })
    }
    const u = userEvent.setup()
    pintarAnadir('desayuno')
    expect(await screen.findByText(`Sueles tomar los ${DIAS[deISO(hoy).getDay()]}`)).toBeInTheDocument()
    const propuesta = await screen.findByRole('region', { name: 'Propuesta de comida habitual' })
    expect(within(propuesta).getByText(/3 veces en el último mes/)).toBeInTheDocument()
    expect(within(propuesta).getByLabelText('Nombre de la comida habitual')).toHaveValue('Yogur de prueba + Pan de prueba')
    await u.click(within(propuesta).getByRole('button', { name: 'Guardar' }))
    await screen.findByText('Guardada: Yogur de prueba + Pan de prueba')
    expect(await listarHabituales()).toHaveLength(1)
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Propuesta de comida habitual' })).not.toBeInTheDocument())
    expect(await screen.findByRole('button', { name: 'Añadir Yogur de prueba + Pan de prueba' })).toBeInTheDocument()
  })
})
