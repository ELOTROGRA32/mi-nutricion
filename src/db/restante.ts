/** Lo que queda de una comida ahora mismo, con la reasignación y el entreno, igual que en «Hoy» (para REC-02). */
import { resumirDia } from '../core/dia'
import { objetivoConEntreno } from '../core/entreno'
import { aISO, minutosDelDia, relacionConHoy } from '../core/fechas'
import type { ObjetivoMacros } from '../core/objetivos'
import { db, type NutricionDB } from './db'
import { entradasDelDia } from './diario'
import { kcalEntrenoPorDia } from './entreno'
import { leerPerfil, leerReasignacion, leerReparto, objetivoVigente } from './perfil'

export async function restanteComida(fecha: string, comidaId: string, ahora: Date = new Date(), base: NutricionDB = db): Promise<ObjetivoMacros | undefined> {
  const [obj, reparto, reasignacion, entradas, perfil, entreno] = await Promise.all([
    objetivoVigente(fecha, base),
    leerReparto(base),
    leerReasignacion(base),
    entradasDelDia(fecha, base),
    leerPerfil(base),
    kcalEntrenoPorDia(fecha, fecha, base),
  ])
  if (!obj) return undefined
  const objetivo = objetivoConEntreno(obj, entreno[fecha] ?? 0, perfil?.modoEntreno ?? 'fijo')
  const r = resumirDia({ entradas, objetivo, reparto, reasignacion, dia: relacionConHoy(fecha, aISO(ahora)), minutosAhora: minutosDelDia(ahora) })
  const c = r.comidas.find((x) => x.id === comidaId)
  if (!c) return undefined
  return {
    kcal: c.objetivo.kcal - c.consumido.kcal,
    proteina: c.objetivo.proteina - c.consumido.proteina,
    grasa: c.objetivo.grasa - c.consumido.grasa,
    carbohidratos: c.objetivo.carbohidratos - c.consumido.carbohidratos,
  }
}
