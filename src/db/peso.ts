/** Registros de peso (SEG-01): uno por día; volver a pesarse el mismo día sustituye el valor. */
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

/** Guarda el peso del día. Devuelve el valor anterior de ese día (para deshacer), si lo había. */
export async function registrarPeso(fecha: string, kg: number, base: NutricionDB = db): Promise<{ id: string; anterior?: number }> {
  const t = ahoraISO()
  const previo = await pesoDelDia(fecha, base)
  if (previo) {
    await base.pesos.update(previo.id, { kg, actualizadoEn: t })
    return { id: previo.id, anterior: previo.kg }
  }
  const id = crypto.randomUUID()
  await base.pesos.add({ id, fecha, kg, creadoEn: t, actualizadoEn: t })
  return { id }
}

/** Deshace un registrarPeso. */
export async function deshacerPeso(r: { id: string; anterior?: number }, base: NutricionDB = db): Promise<void> {
  if (r.anterior !== undefined) await base.pesos.update(r.id, { kg: r.anterior })
  else await base.pesos.update(r.id, { borradoEn: ahoraISO() })
}

export async function eliminarPeso(id: string, base: NutricionDB = db): Promise<void> {
  await base.pesos.update(id, { borradoEn: ahoraISO() })
}
export async function restaurarPeso(id: string, base: NutricionDB = db): Promise<void> {
  await base.pesos.update(id, { borradoEn: undefined })
}
