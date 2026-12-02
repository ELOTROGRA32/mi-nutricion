// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Perfil } from '../core/plan'
import { REPARTO_DEFECTO } from '../core/objetivos'
import { ahoraISO, db, type Alimento } from '../db/db'
import { exportarDatos, ultimaCopia } from '../db/copia'
import { anadirEntrada, entradasDelDia } from '../db/diario'
import { guardarPerfil, guardarReparto, leerPerfil, leerReparto } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Ajustes from './Ajustes'
import Hoy from './Hoy'
import { guardarPreferencias, leerPreferencias } from '../db/preferencias'
import { guardarDiaRevision, leerDiaRevision } from '../db/revision'

configure({ asyncUtilTimeout: 5000 })
const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'perder', ritmoPctSemana: 0.5, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }
const t = ahoraISO()
const arroz: Alimento = { id: 'bedca-arroz', nombre: 'Arroz', nombreNormalizado: 'arroz', fuente: 'bedca', base: '100g', nutrientes: { kcal: 350, proteina: 7, grasa: 1, carbohidratosDisponibles: 77 }, completitud: 4, creadoEn: t, actualizadoEn: t }

beforeAll(async () => {
  await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
  await db.alimentos.put(arroz)
})
afterEach(async () => {
  cleanup()
  await db.entradas.clear()
  await guardarReparto(REPARTO_DEFECTO)
})
const pintar = (alCambiarDatos = () => {}) =>
  render(
    <ProveedorAvisos>
      <Ajustes alCambiarDatos={alCambiarDatos} />
    </ProveedorAvisos>,
  )

describe('Ajustes (entrega 10)', () => {
  it('renombrar, reordenar y repartir las comidas', async () => {
    const u = userEvent.setup()
    pintar()
    const nombre = await screen.findByLabelText('Nombre de la comida 3')
    await u.clear(nombre)
    await u.type(nombre, 'Post-entreno')
    await u.click(screen.getByRole('button', { name: 'Subir Post-entreno' }))
    // 10 % → 15 % deja el total en 105 %: no se puede guardar
    const pct = screen.getByLabelText('Porcentaje de Post-entreno')
    await u.clear(pct)
    await u.type(pct, '15')
    expect(screen.getByText('Total: 105 %')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar comidas' })).toBeDisabled()
    const cena = screen.getByLabelText('Porcentaje de Cena')
    await u.clear(cena)
    await u.type(cena, '25')
    await u.click(screen.getByRole('button', { name: 'Guardar comidas' }))
    await screen.findByText('Comidas guardadas')
    expect((await leerReparto()).map((c) => `${c.nombre} ${c.porcentaje}`)).toEqual(['Desayuno 25', 'Post-entreno 15', 'Comida 35', 'Cena 25'])
  })

  it('no deja quitar una comida con alimentos registrados', async () => {
    await anadirEntrada({ alimento: arroz, cantidad: 70, unidad: 'g', comidaId: 'comida', fecha: '2026-11-30', origen: 'busqueda' })
    const u = userEvent.setup()
    pintar()
    await u.click(await screen.findByRole('button', { name: 'Quitar Comida' }))
    expect(await screen.findByText(/tiene alimentos registrados y no se puede quitar/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Quitar Merienda' }))
    await waitFor(() => expect(screen.queryByLabelText('Porcentaje de Merienda')).not.toBeInTheDocument())
  })

  it('exportar una copia la marca como hecha', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const u = userEvent.setup()
    pintar()
    expect(await screen.findByText('Última copia: nunca')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Exportar copia' }))
    await screen.findByText(/^Copia creada/)
    expect(clic).toHaveBeenCalled()
    expect(await ultimaCopia()).toBeDefined()
    expect(await screen.findByText('Última copia: hoy')).toBeInTheDocument()
  })

  it('importar una copia: resumen y fusión sin borrar', async () => {
    await anadirEntrada({ alimento: arroz, cantidad: 70, unidad: 'g', comidaId: 'comida', fecha: '2026-11-29', origen: 'busqueda' })
    const copia = await exportarDatos()
    await db.entradas.clear()
    await anadirEntrada({ alimento: arroz, cantidad: 80, unidad: 'g', comidaId: 'cena', fecha: '2026-11-30', origen: 'busqueda' })
    const alCambiar = vi.fn()
    const u = userEvent.setup()
    pintar(alCambiar)
    const archivo = new File([JSON.stringify(copia)], 'copia.json', { type: 'application/json' })
    await u.upload(await screen.findByLabelText('Archivo de copia'), archivo)
    expect(await screen.findByText(/1 alimentos registrados en 1 días/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Importar' }))
    await screen.findByText(/^Copia importada/)
    expect(alCambiar).toHaveBeenCalled()
    expect(await entradasDelDia('2026-11-29')).toHaveLength(1)
    expect(await entradasDelDia('2026-11-30')).toHaveLength(1)
  })

  it('borrar todo exige escribir BORRAR', async () => {
    const alCambiar = vi.fn()
    const u = userEvent.setup()
    pintar(alCambiar)
    await u.click(await screen.findByRole('button', { name: 'Borrar todos mis datos…' }))
    const borrar = screen.getByRole('button', { name: 'Borrar definitivamente' })
    expect(borrar).toBeDisabled()
    await u.type(screen.getByLabelText('Escribe BORRAR para confirmar'), 'borrar')
    await u.click(borrar)
    await vi.waitFor(() => expect(alCambiar).toHaveBeenCalled())
    expect(await leerPerfil()).toBeUndefined()
    await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
  })
})


describe('Preferencias y CSV (entrega 10)', () => {
  it('tema claro al momento, nutrientes visibles en Hoy y día de la revisión', async () => {
    const u = userEvent.setup()
    pintar()
    await u.click(await screen.findByRole('radio', { name: 'Claro' }))
    await waitFor(() => expect(document.documentElement.dataset.tema).toBe('claro'))
    await u.click(screen.getByRole('checkbox', { name: 'Barra de fibra' }))
    await u.click(screen.getByRole('checkbox', { name: /Carbohidratos netos/ }))
    await u.click(screen.getByRole('radio', { name: 'L' }))
    await screen.findByText(/El aviso sale en Hoy cada lunes/)
    expect(await leerPreferencias()).toEqual({ tema: 'claro', verFibra: true, verNetos: true })
    expect(await leerDiaRevision()).toBe(1)
    cleanup()

    render(
      <ProveedorAvisos>
        <Hoy perfil={perfil} alAbrirPerfil={() => {}} alAnadir={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('Fibra')).toBeInTheDocument()
    expect(screen.getByText(/Carbohidratos netos \(sin la fibra\)/)).toBeInTheDocument()
    await guardarPreferencias({ tema: 'oscuro', verFibra: false, verNetos: false })
    await guardarDiaRevision(0)
    expect(document.documentElement.dataset.tema).toBe('oscuro')
  })

  it('CSV sin datos avisa en vez de exportar un archivo vacío', async () => {
    const u = userEvent.setup()
    pintar()
    await u.click(await screen.findByRole('button', { name: 'Peso' }))
    expect(await screen.findByText('No hay datos de peso que exportar')).toBeInTheDocument()
  })
})
