// @vitest-environment jsdom
/**
 * Pruebas de extremo a extremo de la fase 3: la app entera (<App />) con la base en IndexedDB.
 * Entrega 1: planificar desde la pestaña Plan, copiar el plan a otro día y marcar ✓ en Hoy.
 * Entrega 3: exportar el plan de esos días a .md.
 */
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { aISO, sumarDias } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { cargarBaseAlimentos } from '../db/alimentos'
import { db } from '../db/db'
import { entradasDelDia } from '../db/diario'
import { guardarPerfil } from '../db/perfil'

configure({ asyncUtilTimeout: 10000 })

// Lo que se exporta se guarda aquí en vez de abrir la hoja de compartir.
const exportados = vi.hoisted(() => [] as { contenido: string; nombre: string }[])
vi.mock('../dispositivo/compartir', async (original) => ({
  ...(await original<typeof import('../dispositivo/compartir')>()),
  compartirArchivo: async (contenido: string, nombre: string) => {
    exportados.push({ contenido, nombre })
    return 'compartido'
  },
}))

const HOY = aISO(new Date())
const MANANA = sumarDias(HOY, 1)
const perfil: Perfil = {
  sexo: 'H',
  fechaNacimiento: '1996-06-15',
  alturaCm: 180,
  pesoKg: 75,
  modoEntreno: 'fijo',
  nivelActividad: 'ligero',
  tipo: 'mantener',
  ritmoPctSemana: 0,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
}

beforeAll(async () => {
  await cargarBaseAlimentos()
}, 30000)

afterEach(async () => {
  cleanup()
  await Promise.all([db.entradas, db.usos, db.objetivos, db.ajustes].map((t) => t.clear()))
})

describe('Fase 3 de extremo a extremo', () => {
  it('planificar el desayuno, copiarlo a mañana y marcarlo como comido en Hoy', async () => {
    await guardarPerfil(perfil, new Date('2020-01-01T12:00:00'))
    const u = userEvent.setup()
    render(<App />)

    // Plan → ＋ en Desayuno → buscar → Planificar.
    await u.click(await screen.findByRole('button', { name: /Plan$/ }))
    expect(await screen.findByText(/Nada planificado para este día/)).toBeInTheDocument()
    await u.click(await screen.findByRole('button', { name: 'Planificar en Desayuno' }))
    expect(await screen.findByText(/^Plan · Hoy/)).toBeInTheDocument()
    await u.type(await screen.findByPlaceholderText('Buscar alimento…'), 'avena')
    await u.click((await screen.findAllByRole('button', { name: /kcal por 100 gramos/ }))[0])
    await u.click(await screen.findByRole('button', { name: /^Planificar .* a Desayuno/ }))
    await u.click(await screen.findByRole('button', { name: '‹ Hecho' }))

    // Vuelve al Plan de hoy con lo planificado; no cuenta como comido.
    const fila = await screen.findByRole('button', { name: /planificado\. Tocar para editar/ })
    expect(fila).toBeInTheDocument()
    let es = await entradasDelDia(HOY)
    expect(es).toHaveLength(1)
    expect(es[0].estado).toBe('planificada')
    expect(await db.usos.count()).toBe(0)

    // Copiar este plan a mañana.
    await u.click(screen.getByRole('button', { name: 'Copiar este plan a otro día…' }))
    const hoja = screen.getByRole('dialog', { name: 'Copiar el plan' })
    await u.click(within(hoja).getByRole('button', { name: 'Mañana' }))
    await u.click(within(hoja).getByRole('button', { name: /^Copiar el plan · Mañana/ }))
    await waitFor(async () => expect((await entradasDelDia(MANANA)).map((e) => e.estado)).toEqual(['planificada']))

    // Exportar hoy y mañana a .md (se puede volver a importar).
    await u.click(screen.getByRole('button', { name: /Exportar plan a .md/ }))
    const exportar = screen.getByRole('dialog', { name: 'Exportar el plan' })
    await u.click(within(exportar).getByRole('button', { name: '7 días desde este' }))
    await u.click(await within(exportar).findByRole('button', { name: 'Exportar 2 días' }))
    await waitFor(() => expect(exportados).toHaveLength(1))
    expect(exportados[0].nombre).toBe(`plan-${HOY}-a-${sumarDias(HOY, 6)}.md`)
    expect(exportados[0].contenido.match(/^# /gm)).toHaveLength(2)
    expect(exportados[0].contenido).toMatch(/## Desayuno · \d+ kcal/)

    // Hoy: sale en gris con ✓; al marcarlo pasa a comido y registra el uso.
    await u.click(screen.getByRole('button', { name: /Hoy$/ }))
    expect(await screen.findByText(/Planificado: \d+ kcal sin marcar/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /^Marcar .* como comido$/ }))
    await waitFor(async () => {
      es = await entradasDelDia(HOY)
      expect(es[0].estado).toBe('comida')
    })
    expect(await db.usos.count()).toBe(1)
    await waitFor(() => expect(screen.queryByText(/Planificado: \d+ kcal sin marcar/)).not.toBeInTheDocument())
    // El de mañana sigue planificado.
    expect((await entradasDelDia(MANANA))[0].estado).toBe('planificada')
  })
})
