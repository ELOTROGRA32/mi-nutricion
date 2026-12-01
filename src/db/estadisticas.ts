/** Datos para estadísticas y rachas (SEG-05, SEG-08): una lectura del diario por periodo. */
import { macrosEntrada } from '../core/dia'
import { objetivoConEntreno } from '../core/entreno'
import type { DiaEstadistica, EntradaTop } from '../core/estadisticas'
import { sumarDias } from '../core/fechas'
import { serieTendencia } from '../core/peso'
import { db, type NutricionDB } from './db'
import { kcalContadas, sesionesEnRango } from './entreno'
import { historialObjetivos, leerPerfil } from './perfil'
import { listarPesos } from './peso'

export interface DatosPeriodo {
  dias: DiaEstadistica[]
  entradas: EntradaTop[]
  peso?: { inicio: number; fin: number; cambioTendencia?: number }
}

export async function datosPeriodo(desde: string, hasta: string, base: NutricionDB = db): Promise<DatosPeriodo> {
  const [entradas, marcas, sesiones, objetivos, perfil, pesos] = await Promise.all([
    base.entradas.where('fecha').between(desde, hasta, true, true).toArray(),
    base.dias.where('fecha').between(desde, hasta, true, true).toArray(),
    sesionesEnRango(desde, hasta, base),
    historialObjetivos(base),
    leerPerfil(base),
    listarPesos(base),
  ])
  const modo = perfil?.modoEntreno ?? 'fijo'
  const incompletos = new Set(marcas.filter((d) => d.incompletoManual).map((d) => d.fecha))
  const porDia = new Map<string, DiaEstadistica>()
  const dias: DiaEstadistica[] = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const d: DiaEstadistica = { fecha: f, hay: false, incompleto: incompletos.has(f), kcal: 0, proteina: 0, carbohidratos: 0, grasa: 0, fibra: 0, kcalEntreno: 0, sesiones: 0 }
    porDia.set(f, d)
    dias.push(d)
  }
  const top: EntradaTop[] = []
  for (const e of entradas) {
    if (e.borradoEn || e.estado !== 'comida') continue
    const d = porDia.get(e.fecha)
    if (!d) continue
    const m = macrosEntrada(e.nutrientes)
    const fibra = e.nutrientes.fibra ?? 0
    d.hay = true
    d.kcal += m.kcal
    d.proteina += m.proteina
    d.carbohidratos += m.carbohidratos
    d.grasa += m.grasa
    d.fibra += fibra
    top.push({ nombre: e.nombre, kcal: m.kcal, proteina: m.proteina, carbohidratos: m.carbohidratos, grasa: m.grasa, fibra })
  }
  for (const s of sesiones) {
    const d = porDia.get(s.fecha)
    if (!d) continue
    d.sesiones++
    d.kcalEntreno += kcalContadas(s)
  }
  for (const d of dias) {
    const o = objetivos.find((x) => x.vigenteDesde <= d.fecha) // del más reciente al más antiguo
    if (o) d.objetivo = { ...objetivoConEntreno(o, d.kcalEntreno, modo), fibra: o.fibra }
  }
  const enPeriodo = pesos.filter((p) => p.fecha >= desde && p.fecha <= hasta).sort((a, b) => a.fecha.localeCompare(b.fecha))
  let peso: DatosPeriodo['peso']
  if (enPeriodo.length) {
    peso = { inicio: enPeriodo[0].kg, fin: enPeriodo[enPeriodo.length - 1].kg }
    const serie = serieTendencia(pesos.map((p) => ({ fecha: p.fecha, kg: p.kg })), hasta)
    const ini = serie.find((x) => x.fecha === sumarDias(desde, -1)) ?? serie.find((x) => x.fecha >= desde)
    const fin = serie.find((x) => x.fecha === hasta) ?? serie[serie.length - 1]
    if (ini && fin && ini.fecha < fin.fecha) peso.cambioTendencia = fin.tendencia - ini.tendencia
  }
  return { dias, entradas: top, peso }
}

/** Días desde el primer registro (como mucho 2 años) hasta hoy, para las rachas. */
export async function diasParaRachas(hoy: string, base: NutricionDB = db): Promise<DiaEstadistica[]> {
  const primera = await base.entradas.orderBy('fecha').first()
  if (!primera) return []
  const limite = sumarDias(hoy, -730)
  const desde = primera.fecha > limite ? primera.fecha : limite
  return (await datosPeriodo(desde > hoy ? hoy : desde, hoy, base)).dias
}
