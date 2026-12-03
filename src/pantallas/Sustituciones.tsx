/**
 * Sustituciones (P-17, PLA-04; fase 3 entrega 5). Dentro de la hoja de un alimento:
 * - planificado → «Cambiar» lo sustituye (con deshacer);
 * - ya comido → no cambia el pasado: propone sustitutos para la próxima vez y los planifica para mañana.
 */
import { macrosEntrada, type EntradaResumen } from '../core/dia'
import { aISO, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import { NOMBRE_CRITERIO, type Alternativa } from '../core/sustitucion'
import { db } from '../db/db'
import { anadirEntrada, eliminarEntradas, useConsulta } from '../db/diario'
import { deshacerSustitucion, sustitucionesDeEntrada, sustituirEntrada } from '../db/sustitucion'
import { useAvisos } from '../ui/componentes'

const conSigno = (x: number) => (x > 0 ? `+${formatoNumero(x)}` : formatoNumero(x))

export function Sustituciones({ e, alVolver, alHecho }: { e: EntradaResumen; alVolver: () => void; alHecho: () => void }) {
  const { avisar } = useAvisos()
  const datos = useConsulta(() => sustitucionesDeEntrada(e.id), [e.id])
  const planificada = e.estado === 'planificada'
  const kcalOriginal = macrosEntrada(e.nutrientes).kcal

  const elegir = async (a: Alternativa) => {
    try {
      if (planificada) {
        const previa = await sustituirEntrada(e.id, a.alimentoId, a.cantidad)
        avisar(`Cambiado por ${a.nombre}`, () => deshacerSustitucion(previa))
      } else {
        const alimento = await db.alimentos.get(a.alimentoId)
        if (!alimento) return
        const nueva = await anadirEntrada({ alimento, cantidad: a.cantidad, unidad: a.unidad, comidaId: e.comidaId, fecha: sumarDias(aISO(new Date()), 1), origen: 'sustitucion', plan: true })
        avisar(`Planificado para mañana: ${a.nombre}`, () => eliminarEntradas([nueva.id]))
      }
      alHecho()
    } catch (err) {
      avisar((err as Error).message)
    }
  }

  const unidadCriterio = datos?.criterio === 'kcal' ? 'kcal' : 'g'
  return (
    <div className="sustituciones">
      <button className="enlace" onClick={alVolver}>
        ‹ Volver
      </button>
      {!planificada && <p className="sub">Ya lo comiste: eso no cambia. Estas son alternativas para la próxima vez; puedes planificarlas para mañana.</p>}
      {!datos ? (
        <p className="sub">Buscando alternativas…</p>
      ) : datos.alternativas.length === 0 ? (
        <p className="sub">No he encontrado alternativas parecidas para este alimento.</p>
      ) : (
        <>
          <p className="sub">
            Con la misma {datos.criterio === 'kcal' ? 'energía' : NOMBRE_CRITERIO[datos.criterio]}: {formatoNumero(datos.objetivo, datos.criterio === 'kcal' ? 0 : 1)} {unidadCriterio}.
          </p>
          <ul className="lista-sustitutos" aria-label="Alternativas">
            {datos.alternativas.map((a) => {
              const m = macrosEntrada(a.nutrientes)
              return (
                <li key={a.alimentoId}>
                  <div>
                    <strong>{a.nombre}</strong> · {formatoNumero(a.cantidad)} {a.unidad}
                    {a.habitual && <span className="sub"> · lo sueles tomar</span>}
                    <div className="sub">
                      {formatoNumero(m.kcal)} kcal ({conSigno(m.kcal - kcalOriginal)}) · P {formatoNumero(m.proteina, 1)} g · C {formatoNumero(m.carbohidratos, 1)} g · G {formatoNumero(m.grasa, 1)} g
                    </div>
                  </div>
                  <button className="boton boton-secundario" aria-label={planificada ? `Cambiar por ${a.nombre}` : `Planificar mañana ${a.nombre}`} onClick={() => elegir(a)}>
                    {planificada ? 'Cambiar' : 'Mañana'}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {datos && datos.excluidos.length > 0 && <p className="pie">No salen nunca: {datos.excluidos.join(', ')} (lo que no tomas, en Importar .md → «Para tu chat»).</p>}
    </div>
  )
}
