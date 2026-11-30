// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import { ahoraISO, db } from '../db/db'
import TarjetaNutricionDias from './GraficaNutricion'

configure({ asyncUtilTimeout: 5000 })
const hoy = aISO(new Date())
const t = ahoraISO()
afterEach(async () => {
  cleanup()
  await Promise.all([db.entradas.clear(), db.objetivos.clear()])
})
const entrada = (fecha: string, kcal: number, proteina: number) =>
  db.entradas.add({ id: crypto.randomUUID(), fecha, comidaId: 'comida', tipo: 'manual', nombre: 'x', cantidad: 1, unidad: 'g', gramos: 0, nutrientes: { kcal, proteina, grasa: 0, carbohidratosDisponibles: 0 }, estado: 'comida', origen: 'manual', orden: 0, creadoEn: t, actualizadoEn: t })

describe('Gráfica de calorías y proteína por día', () => {
  it('media y días en rango sin contar hoy; cambiar a proteína', async () => {
    await db.objetivos.add({ id: 'o', vigenteDesde: '2020-01-01', kcal: 2000, proteina: 150, grasa: 60, carbohidratos: 220, fibra: 30, preset: 'x', personalizado: false, origen: 'calculo', creadoEn: t, actualizadoEn: t })
    await entrada(sumarDias(hoy, -2), 2100, 140) // en rango; proteína ≥ 90 %
    await entrada(sumarDias(hoy, -1), 2500, 100) // fuera de rango
    await entrada(hoy, 600, 30) // en curso: no cuenta
    const u = userEvent.setup()
    render(<TarjetaNutricionDias hoy={hoy} />)
    expect(await screen.findByText('2300')).toBeInTheDocument()
    expect(screen.getByText('1 de 2')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^Calorías de los últimos 7 días: media 2300 kcal/ })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Proteína' }))
    expect(await screen.findByText('Proteína por día')).toBeInTheDocument()
    expect(screen.getByText('120')).toBeInTheDocument()
    expect(screen.getByText('1 de 2')).toBeInTheDocument()
  })
})
