// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { aISO, sumarDias } from '../core/fechas'
import { ahoraISO, db } from '../db/db'
import { guardarObjetivoManual } from '../db/perfil'
import { IndicadorRacha, TarjetaEstadisticas, TarjetaRachas } from './Estadisticas'

configure({ asyncUtilTimeout: 10000 })
afterEach(async () => {
  cleanup()
  await Promise.all([db.entradas.clear(), db.objetivos.clear(), db.dias.clear()])
})
const HOY = aISO(new Date())

async function datos() {
  await guardarObjetivoManual({ kcal: 2000, proteina: 150, grasa: 70, carbohidratos: 200 }, new Date(sumarDias(HOY, -40) + 'T12:00:00'))
  const t = ahoraISO()
  // 5 días seguidos hasta ayer: 3 en objetivo (2000 kcal, 150 g) y 2 por encima (2500 kcal).
  for (let i = 1; i <= 5; i++) {
    const kcal = i <= 3 ? 2000 : 2500
    await db.entradas.add({ id: `e${i}`, fecha: sumarDias(HOY, -i), comidaId: 'comida', tipo: 'alimento', nombre: i % 2 ? 'Pollo' : 'Arroz', cantidad: 100, unidad: 'g', gramos: 100, nutrientes: { kcal, proteina: 150, grasa: 70, carbohidratosDisponibles: 200, fibra: 20 }, estado: 'comida', origen: 'busqueda', orden: 0, creadoEn: t, actualizadoEn: t })
  }
}

describe('Estadísticas y rachas', () => {
  it('resumen del periodo con adherencia, medias y lo que más aporta', async () => {
    await datos()
    const u = userEvent.setup()
    render(<TarjetaEstadisticas hoy={HOY} />)
    const tarjeta = await screen.findByRole('region', { name: 'Estadísticas' })
    await u.click(within(tarjeta).getByRole('radio', { name: 'Semana' }))
    expect(await within(tarjeta).findByText('5 de 6 (83 %)')).toBeInTheDocument()
    expect(within(tarjeta).getAllByText('3 (60 %)')).toHaveLength(2) // en rango y en objetivo
    expect(within(tarjeta).getByRole('row', { name: /Energía/ })).toHaveTextContent('2200 kcal')
    await u.click(within(tarjeta).getByRole('radio', { name: 'Prot.' }))
    expect(within(tarjeta).getByText('Pollo')).toBeInTheDocument()
  })

  it('rachas e indicador en Hoy', async () => {
    await datos()
    render(
      <>
        <TarjetaRachas hoy={HOY} />
        <IndicadorRacha hoy={HOY} />
      </>,
    )
    expect(await screen.findByText('🔥 5 días seguidos registrando')).toBeInTheDocument()
    const rachas = await screen.findByRole('region', { name: 'Rachas' })
    expect(within(rachas).getByText('días seguidos en objetivo').previousSibling).toHaveTextContent('3')
  })
})
