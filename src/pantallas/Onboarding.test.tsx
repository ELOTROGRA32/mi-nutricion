// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { leerPerfil, objetivoVigente } from '../db/perfil'
import { ProveedorAvisos } from '../ui/componentes'
import Onboarding from './Onboarding'

// Con muchas pruebas en paralelo la búsqueda puede tardar más de 1 s.
configure({ asyncUtilTimeout: 5000 })

afterEach(() => cleanup())

describe('Onboarding (flujo F-01)', () => {
  it('recorre los pasos, muestra el objetivo explicado y lo guarda', async () => {
    const u = userEvent.setup()
    const alTerminar = vi.fn()
    const { container } = render(
      <ProveedorAvisos>
        <Onboarding alTerminar={alTerminar} />
      </ProveedorAvisos>,
    )

    await u.click(screen.getByRole('button', { name: 'Empezar' }))

    // Paso 1: datos
    const siguiente = () => screen.getByRole('button', { name: 'Siguiente' })
    expect(siguiente()).toBeDisabled()
    await u.click(screen.getByRole('radio', { name: 'Hombre' }))
    const fecha = container.querySelector('input[type="date"]') as HTMLInputElement
    await u.type(fecha, '1996-06-15')
    const [altura, peso] = Array.from(container.querySelectorAll('input[inputmode="decimal"]')) as HTMLInputElement[]
    await u.type(altura, '180')
    await u.type(peso, '80')
    expect(siguiente()).toBeEnabled()
    await u.click(siguiente())

    // Paso 2: actividad (por defecto «según entrenamiento»; cambiamos a fijo + ligero)
    expect(screen.getByRole('radio', { name: /Según entrenamiento/ })).toHaveAttribute('aria-checked', 'true')
    await u.click(screen.getByRole('radio', { name: /^Fijo/ }))
    expect(siguiente()).toBeDisabled()
    await u.click(screen.getByRole('radio', { name: /^Ligero/ }))
    await u.click(siguiente())

    // Paso 3: objetivo (perder 0,5 % por defecto) → paso 4 seguridad → resultado
    await u.click(siguiente())
    await u.click(siguiente())
    expect(screen.getByText('2319 kcal', { selector: '.grande' })).toBeInTheDocument()
    expect(screen.getByText('¿Por qué este objetivo?')).toBeInTheDocument()
    expect(screen.getByText('1780 kcal')).toBeInTheDocument() // metabolismo basal

    await u.click(screen.getByRole('button', { name: 'Empezar a usar la app' }))
    await vi.waitFor(() => expect(alTerminar).toHaveBeenCalled())
    expect((await leerPerfil())?.pesoKg).toBe(80)
    expect((await objetivoVigente())?.kcal).toBeCloseTo(2319, 6)
  })

  it('valida los datos fuera de rango', async () => {
    const u = userEvent.setup()
    const { container } = render(<Onboarding alTerminar={() => {}} />)
    await u.click(screen.getByRole('button', { name: 'Empezar' }))
    const [altura] = Array.from(container.querySelectorAll('input[inputmode="decimal"]')) as HTMLInputElement[]
    await u.type(altura, '90')
    expect(screen.getByText('Altura entre 120 y 230 cm')).toBeInTheDocument()
  })
})
