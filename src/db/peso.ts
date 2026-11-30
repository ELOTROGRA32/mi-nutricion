/** Registros de peso (SEG-01): uno por día; volver a pesarse el mismo día sustituye el valor. Opcionalmente, % de grasa. */
import { ahoraISO, db, type NutricionDB, type RegistroPeso } from './db'

export async function listarPesos(base: NutricionDB = db): Promise<RegistroPeso[]> {
  return (await base.pesos.orderBy('fecha').toArray()).filter((p) => !p.borradoEn)
}

export async function pesoDelDia(fecha: string, base: NutricionDB = db): Promise<RegistroPeso | undefined> {
  return (await base.pesos.where('fecha').equals(fecha).toArray()).find((p) => !p.borradoEn)
}

export async function ultimoPeso(base: NutricionDB = db): Promise<RegistroPeso | undefined> {
  const l = await listarPesos(base)
  return l[l.length - 1]
}

export interface CambioPeso {
  id: string
  anterior?: number
  grasaAnterior?: number
}

/**
 * Guarda el peso del día y, si se indica, el % de grasa (null = quitarlo; undefined = no tocarlo).
 * Devuelve los valores anteriores de ese día (para deshacer).
 */
export async function registrarPeso(fecha: string, kg: number, base: NutricionDB = db, grasaPct?: number | null): Promise<CambioPeso> {
  const t = ahoraISO()
  const previo = await pesoDelDia(fecha, base)
  if (previo) {
    const cambios: Partial<RegistroPeso> = { kg, actualizadoEn: t }
    if (grasaPct !== undefined) cambios.grasaPct = grasaPct ?? undefined
    await base.pesos.update(previo.id, cambios)
    return { id: previo.id, anterior: previo.kg, grasaAnterior: previo.grasaPct }
  }
  const id = crypto.randomUUID()
  await base.pesos.add({ id, fecha, kg, ...(grasaPct != null ? { grasaPct } : {}), creadoEn: t, actualizadoEn: t })
  return { id }
}

/** Deshace un registrarPeso. */
export async function deshacerPeso(r: CambioPeso, base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  if (r.anterior !== undefined) await base.pesos.update(r.id, { kg: r.anterior, grasaPct: r.grasaAnterior, actualizadoEn: t })
  else await base.pesos.update(r.id, { borradoEn: t, actualizadoEn: t })
}

export async function eliminarPeso(id: string, base: NutricionDB = db): Promise<void> {
  const t = ahoraISO()
  await base.pesos.update(id, { borradoEn: t, actualizadoEn: t })
}
export async function restaurarPeso(id: string, base: NutricionDB = db): Promise<void> {
  await base.pesos.update(id, { borradoEn: undefined, actualizadoEn: ahoraISO() })
}
