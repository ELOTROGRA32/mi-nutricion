// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import type { Perfil } from '../core/plan'
import { ahoraISO, db } from '../db/db'
import { guardarObjetivoManual, guardarPerfil, leerPerfil, objetivoVigente } from '../db/perfil'
import { listarFases } from '../db/fases'
import { ProveedorAvisos } from '../ui/componentes'
import { TarjetaFases } from './Fases'
import PantallaRevision from './Revision'

configure({ asyncUtilTimeout: 10000 })
afterEach(async () => {
  cleanup()
  await Promise.all([db.entradas.clear(), db.pesos.clear(), db.objetivos.clear(), db.ajustes.clear(), db.checkins.clear(), db.fases.clear(), db.dias.clear()])
})

const HOY = aISO(new Date())
const perfil: Perfil = { sexo: 'H', fechaNacimiento: '1996-06-15', alturaCm: 180, pesoKg: 80, modoEntreno: 'fijo', nivelActividad: 'ligero', tipo: 'perder', ritmoPctSemana: 0.5, preset: 'equilibrado', seguridad: { embarazo: false, lactancia: false, tca: false } }

async function conDatos(dias = 14) {
  await guardarPerfil(perfil, new Date(sumarDias(HOY, -60) + 'T12:00:00'))
  await guardarObjetivoManual({ kcal: 2100, proteina: 160, grasa: 70, carbohidratos: 207.5 }, new Date(sumarDias(HOY, -60) + 'T12:00:00'))
  const t = ahoraISO()
  for (let i = 1; i <= dias; i++) {
    await db.entradas.add({ id: `e${i}`, fecha: sumarDias(HOY, -i), comidaId: 'comida', tipo: 'alimento', nombre: 'Arroz', cantidad: 100, unidad: 'g', gramos: 100, nutrientes: { kcal: 2200, proteina: 150, grasa: 70, carbohidratosDisponibles: 230 }, estado: 'comida', origen: 'busqueda', orden: 0, creadoEn: t, actualizadoEn: t })
  }
  for (let i = 0; i < 60; i++) await db.pesos.add({ id: `p${i}`, fecha: sumarDias(HOY, -60 + i), kg: 80 - (0.25 / 7) * i, creadoEn: t, actualizadoEn: t })
}

describe('Pantalla de revisión semanal', () => {
  it('muestra el gasto real y la propuesta; Aceptar cambia el objetivo', async () => {
    await conDatos()
    const u = userEvent.setup()
    let cerrada = false
    render(
      <ProveedorAvisos>
        <PantallaRevision hoy={HOY} modo="fijo" alCerrar={() => (cerrada = true)} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('Gasto real estimado')).toBeInTheDocument()
    expect(screen.getByText('7 de 7 · 14 de 14')).toBeInTheDocument()
    const aceptar = await screen.findByRole('button', { name: /^Aceptar \d+ kcal/ })
    const kcal = Number(aceptar.textContent!.replace(/\D/g, ''))
    await u.click(aceptar)
    await waitFor(() => expect(cerrada).toBe(true))
    expect((await objetivoVigente(HOY))!).toMatchObject({ kcal, origen: 'checkin' })
  })

  it('con pocos días no propone y explica qué falta; marcar un día como incompleto', async () => {
    await conDatos(4)
    const u = userEvent.setup()
    render(
      <ProveedorAvisos>
        <PantallaRevision hoy={HOY} modo="fijo" alCerrar={() => {}} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('Aún no puedo proponer')).toBeInTheDocument()
    expect(screen.getByText(/4 de 5 días completos/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Aceptar/ })).not.toBeInTheDocument()
    await u.click(screen.getByLabelText(`Día incompleto ${sumarDias(HOY, -1)}`))
    expect(await screen.findByText(/3 de 5 días completos/)).toBeInTheDocument()
  })
})

describe('Fases', () => {
  it('Nueva fase: resumen de la actual, elegir mantener y empezar', async () => {
    await conDatos()
    const u = userEvent.setup()
    let p: Perfil | undefined
    render(
      <ProveedorAvisos>
        <TarjetaFases hoy={HOY} alCambiarPerfil={(x) => (p = x)} />
      </ProveedorAvisos>,
    )
    expect(await screen.findByText('Fase actual: Perder grasa')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Nueva fase' }))
    const hoja = await screen.findByRole('dialog', { name: 'Nueva fase' })
    expect(await within(hoja).findByText('14 de 60 (23 %)')).toBeInTheDocument()
    await u.click(within(hoja).getByRole('radio', { name: 'Mantener' }))
    expect(await within(hoja).findByText(/Nuevo objetivo:/)).toBeInTheDocument()
    await u.click(within(hoja).getByRole('button', { name: 'Empezar fase' }))
    await waitFor(() => expect(p?.tipo).toBe('mantener'))
    expect(await listarFases()).toHaveLength(1)
    expect((await leerPerfil())!.tipo).toBe('mantener')
    expect(await screen.findByText('Fase actual: Mantener')).toBeInTheDocument()
  }, 30000)
})
