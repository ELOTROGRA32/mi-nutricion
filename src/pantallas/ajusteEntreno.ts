/** Objetivo de cada día con el extra del entrenamiento (ENT-04), para Hoy, el calendario y las gráficas. */
import { useCallback } from 'react'
import { objetivoConEntreno } from '../core/entreno'
import type { ModoEntreno, ObjetivoMacros } from '../core/objetivos'
import { useConsulta } from '../db/diario'
import { kcalEntrenoPorDia, leerFactor } from '../db/entreno'
import { leerPerfil } from '../db/perfil'

export type AjusteDia = <T extends ObjetivoMacros>(fecha: string, base: T | undefined) => (T & { extra: number }) | undefined

/**
 * Devuelve una función que ajusta el objetivo de un día del rango [desde, hasta].
 * Si no se pasa el modo, se lee del perfil.
 */
export function useAjusteEntreno(desde: string, hasta: string, modo?: ModoEntreno): { ajustar: AjusteDia; kcal: Record<string, number> | undefined; factor: number | undefined; modo: ModoEntreno | undefined } {
  const kcal = useConsulta(() => kcalEntrenoPorDia(desde, hasta), [desde, hasta])
  const factor = useConsulta(() => leerFactor(), [])
  const perfil = useConsulta(async () => (modo ? null : ((await leerPerfil()) ?? null)), [modo])
  const m: ModoEntreno | undefined = modo ?? perfil?.modoEntreno
  const ajustar = useCallback<AjusteDia>(
    (fecha, base) => {
      if (!base) return undefined
      const r = objetivoConEntreno(base, kcal?.[fecha] ?? 0, factor ?? 0.75, m ?? 'fijo')
      return { ...base, kcal: r.kcal, carbohidratos: r.carbohidratos, extra: r.extra }
    },
    [kcal, factor, m],
  )
  return { ajustar, kcal, factor, modo: m }
}
