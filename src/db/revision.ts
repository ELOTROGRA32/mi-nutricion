/** Revisión semanal (SEG-06): datos de la ventana, propuesta, decisión con deshacer y días incompletos. */
import { sumarDias } from '../core/fechas'
import { calcularObjetivo, type Perfil } from '../core/plan'
import { calcularCheckin, macrosPropuesta, ultimoDiaRevision, VENTANA_DIAS, type DiaCheckin, type ResultadoCheckin } from '../core/recalibracion'
import { ahoraISO, db, type CheckIn, type NutricionDB, type Objetivo } from './db'
import { totalesPorDia } from './diario'
import { kcalEntrenoPorDia } from './entreno'
import { leerPerfil, objetivoVigente } from './perfil'
import { listarPesos } from './peso'

const CLAVE_DIA = 'revision.dia'
/** Día de la revisión por defecto: domingo (F-13). */
export const DIA_REVISION_DEFECTO = 0

export async function leerDiaRevision(base: NutricionDB = db): Promise<number> {
  const v = (await base.ajustes.get(CLAVE_DIA))?.valor
  return typeof v === 'number' && v >= 0 && v <= 6 ? v : DIA_REVISION_DEFECTO
}

export async function guardarDiaRevision(dia: number, base: NutricionDB = db): Promise<void> {
  await base.ajustes.put({ clave: CLAVE_DIA, valor: dia })
}

export async function listarCheckins(base: NutricionDB = db): Promise<CheckIn[]> {
  return (await base.checkins.orderBy('fecha').reverse().toArray()).filter((c) => !c.borradoEn)
}

/** Días de la ventana (kcal, si hay registros, marca manual y kcal de entreno). */
export async function diasVentana(desde: string, hasta: string, base: NutricionDB = db): Promise<(DiaCheckin & { proteina: number; carbohidratos: number; grasa: number })[]> {
  const [totales, entreno, marcas] = await Promise.all([totalesPorDia(desde, hasta, base), kcalEntrenoPorDia(desde, hasta, base), base.dias.where('fecha').between(desde, hasta, true, true).toArray()])
  const incompletos = new Set(marcas.filter((d) => d.incompletoManual).map((d) => d.fecha))
  const res = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const t = totales[f]
    res.push({ fecha: f, kcal: t?.kcal ?? 0, proteina: t?.proteina ?? 0, carbohidratos: t?.carbohidratos ?? 0, grasa: t?.grasa ?? 0, hay: !!t, incompletoManual: incompletos.has(f), kcalEntreno: entreno[f] ?? 0 })
  }
  return res
}

export interface DatosRevision {
  hoy: string
  resultado: ResultadoCheckin
  objetivo: Objetivo
  perfil: Perfil
  /** Ya hiciste la revisión de esta semana. */
  hecha?: CheckIn
}

/** Calcula la revisión de hoy: ventana de 14 días que termina ayer. */
export async function prepararRevision(hoy: string, base: NutricionDB = db): Promise<DatosRevision | undefined> {
  const [perfil, objetivo] = await Promise.all([leerPerfil(base), objetivoVigente(hoy, base)])
  if (!perfil || !objetivo) return undefined
  const hasta = sumarDias(hoy, -1)
  const desde = sumarDias(hasta, -(VENTANA_DIAS - 1))
  const [dias, pesos, checkins, diaRev] = await Promise.all([diasVentana(desde, hasta, base), listarPesos(base), listarCheckins(base), leerDiaRevision(base)])
  const anterior = checkins.find((c) => c.decision !== 'saltar' && c.tdeeSuavizado !== undefined && c.fecha < hoy)
  const calc = calcularObjetivo(perfil, new Date(hoy + 'T12:00:00'))
  const resultado = calcularCheckin({
    hasta,
    dias,
    pesajes: pesos.map((p) => ({ fecha: p.fecha, kg: p.kg })),
    bmr: calc.bmr,
    modo: perfil.modoEntreno,
    tipo: perfil.tipo,
    ritmoPctSemana: perfil.ritmoPctSemana,
    objetivoKcal: objetivo.kcal,
    tdeeAnterior: anterior?.tdeeSuavizado ?? objetivo.desglose?.tdee ?? calc.tdee,
  })
  const desdeRevision = ultimoDiaRevision(hoy, diaRev)
  const hecha = checkins.find((c) => c.fecha >= desdeRevision)
  return { hoy, resultado, objetivo, perfil, ...(hecha ? { hecha } : {}) }
}

/** ¿Toca la revisión? Desde el día elegido hasta hacerla (o saltarla), si hay algo registrado en la semana. */
export async function revisionPendiente(hoy: string, base: NutricionDB = db): Promise<boolean> {
  const desdeRevision = ultimoDiaRevision(hoy, await leerDiaRevision(base))
  if ((await listarCheckins(base)).some((c) => c.fecha >= desdeRevision)) return false
  const semana = await totalesPorDia(sumarDias(hoy, -7), sumarDias(hoy, -1), base)
  return Object.keys(semana).length > 0
}

export interface DeshacerRevision {
  checkinId: string
  objetivoId?: string
  objetivoPrevio?: Objetivo
}

/** Guarda la decisión. «Aceptar» crea un objetivo nuevo (origen «checkin») vigente desde hoy. */
export async function decidirRevision(d: DatosRevision, decision: CheckIn['decision'], base: NutricionDB = db): Promise<DeshacerRevision> {
  const r = d.resultado
  if (decision === 'aceptar' && r.propuestaKcal === undefined) throw new Error('No hay propuesta que aceptar')
  const t = ahoraISO()
  const c: CheckIn = {
    id: crypto.randomUUID(),
    fecha: d.hoy,
    desde: r.desde,
    hasta: r.hasta,
    diasValidos: r.validos14,
    pesajes: r.pesajes14,
    kcalEntrenoMedia: r.kcalEntrenoMedia,
    objetivoAntesKcal: d.objetivo.kcal,
    decision,
    ...(r.deltaTendenciaKg !== undefined ? { deltaTendenciaKg: r.deltaTendenciaKg } : {}),
    ...(r.kcalMedia !== undefined ? { kcalMedia: r.kcalMedia } : {}),
    ...(r.tdeeReal !== undefined ? { tdeeReal: r.tdeeReal } : {}),
    ...(r.tdeeSuavizado !== undefined ? { tdeeSuavizado: r.tdeeSuavizado } : {}),
    ...(r.propuestaKcal !== undefined ? { propuestaKcal: r.propuestaKcal } : {}),
    creadoEn: t,
    actualizadoEn: t,
  }
  const res: DeshacerRevision = { checkinId: c.id }
  await base.transaction('rw', base.checkins, base.objetivos, async () => {
    await base.checkins.add(c)
    if (decision === 'aceptar') {
      const id = `obj-${d.hoy}`
      res.objetivoId = id
      res.objetivoPrevio = await base.objetivos.get(id)
      const nuevo: Objetivo = {
        ...d.objetivo,
        ...macrosPropuesta(d.objetivo, r.propuestaKcal!),
        id,
        vigenteDesde: d.hoy,
        origen: 'checkin',
        creadoEn: res.objetivoPrevio?.creadoEn ?? t,
        actualizadoEn: t,
      }
      await base.objetivos.put(nuevo)
    }
  })
  return res
}

export async function deshacerRevision(u: DeshacerRevision, base: NutricionDB = db): Promise<void> {
  await base.transaction('rw', base.checkins, base.objetivos, async () => {
    await base.checkins.delete(u.checkinId)
    if (u.objetivoId) {
      if (u.objetivoPrevio) await base.objetivos.put(u.objetivoPrevio)
      else await base.objetivos.delete(u.objetivoId)
    }
  })
}

/** RN-24: marcar o desmarcar un día como incompleto (se excluye de la revisión y de las medias). */
export async function marcarIncompleto(fecha: string, incompleto: boolean, base: NutricionDB = db): Promise<void> {
  const d = await base.dias.get(fecha)
  await base.dias.put({ ...(d ?? { fecha }), incompletoManual: incompleto || undefined })
}
