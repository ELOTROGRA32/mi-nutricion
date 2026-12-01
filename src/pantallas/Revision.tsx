/**
 * Revisión semanal (fase 2, entrega 8; SEG-06, P-25): gasto real con tu tendencia de peso y propuesta
 * de objetivo. Aceptar / Mantener / Saltar esta semana. Nunca cambia el objetivo sin tu confirmación.
 */
import { deISO, etiquetaFecha, nombreDiaCorto } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import { CAMBIO_MAX_SEMANA, macrosPropuesta, MIN_DIAS_VALIDOS_7, MIN_PESAJES_14, type DiaValidado } from '../core/recalibracion'
import type { CheckIn } from '../db/db'
import { useConsulta } from '../db/diario'
import { decidirRevision, deshacerRevision, guardarDiaRevision, leerDiaRevision, listarCheckins, marcarIncompleto, prepararRevision, revisionPendiente } from '../db/revision'
import { useAvisos } from '../ui/componentes'
import { Segmentado } from '../ui/formulario'

const DIAS = ['D', 'L', 'M', 'X', 'J', 'V', 'S']
const NOMBRE_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const DECISION: Record<CheckIn['decision'], string> = { aceptar: 'aceptada', mantener: 'mantenido', saltar: 'saltada' }

const kg = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatoNumero(Math.abs(v), 2)} kg`
const corta = (iso: string) => deISO(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })

/** Aviso en Hoy cuando toca la revisión. */
export function AvisoRevision({ hoy, alAbrir }: { hoy: string; alAbrir: () => void }) {
  const pendiente = useConsulta(() => revisionPendiente(hoy), [hoy])
  if (!pendiente) return null
  return (
    <section className="tarjeta aviso-revision">
      <div className="comida-cabecera">
        <h2>📊 Toca la revisión semanal</h2>
        <button className="chip chip-acento" onClick={alAbrir}>
          Ver
        </button>
      </div>
      <p className="sub">Tu gasto real con la tendencia de tu peso y, si hace falta, una propuesta de objetivo. No cambia nada sin que lo confirmes.</p>
    </section>
  )
}

export default function PantallaRevision({ hoy, modo, alCerrar }: { hoy: string; modo: 'fijo' | 'entreno'; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const datos = useConsulta(() => prepararRevision(hoy), [hoy])
  const dia = useConsulta(() => leerDiaRevision(), [])
  const historial = useConsulta(() => listarCheckins(), [])

  const cabecera = (
    <header className="pasos-cabecera">
      <button className="enlace" onClick={alCerrar}>
        ‹ Volver
      </button>
      <span className="sub">Revisión semanal</span>
    </header>
  )
  if (datos === undefined) return <main className="pantalla">{cabecera}</main>
  if (!datos) {
    return (
      <main className="pantalla">
        {cabecera}
        <p className="sub">Completa tu perfil y tu objetivo primero.</p>
      </main>
    )
  }
  const r = datos.resultado
  const p = r.propuestaKcal
  const nuevo = p !== undefined ? macrosPropuesta(datos.objetivo, p) : undefined
  const decidir = async (d: CheckIn['decision']) => {
    const u = await decidirRevision(datos, d)
    avisar(d === 'aceptar' ? `Objetivo actualizado: ${formatoNumero(p!)} kcal` : d === 'mantener' ? 'Mantienes tu objetivo' : 'Semana saltada: no cambia nada', () => deshacerRevision(u))
    alCerrar()
  }

  return (
    <main className="pantalla">
      {cabecera}
      <h2>
        Del {corta(r.desde)} al {corta(r.hasta)}
      </h2>
      {datos.hecha && (
        <p className="aviso">
          Ya hiciste la revisión de esta semana ({etiquetaFecha(datos.hecha.fecha, hoy).toLowerCase()}: {DECISION[datos.hecha.decision]}). Puedes volver a hacerla si has cambiado algo.
        </p>
      )}

      <section className="tarjeta">
        <div className="fila">
          <span>Días completos</span>
          <strong>
            {r.validos7} de 7 · {r.validos14} de 14
          </strong>
        </div>
        <div className="fila">
          <span>Pesajes en 14 días</span>
          <strong>{r.pesajes14}</strong>
        </div>
        {r.deltaTendenciaKg !== undefined && r.diasDelta && (
          <div className="fila">
            <span>Tendencia del peso</span>
            <strong>
              {kg(r.deltaTendenciaKg)} ({kg((r.deltaTendenciaKg / r.diasDelta) * 7)}/semana)
            </strong>
          </div>
        )}
        {r.kcalMedia !== undefined && (
          <div className="fila">
            <span>Media comida (días completos)</span>
            <strong>{formatoNumero(r.kcalMedia)} kcal</strong>
          </div>
        )}
        {modo === 'entreno' && r.kcalEntrenoMedia > 0 && (
          <div className="fila">
            <span>Entreno contado (media diaria)</span>
            <strong>{formatoNumero(r.kcalEntrenoMedia)} kcal</strong>
          </div>
        )}
        {r.tdeeReal !== undefined && (
          <div className="fila">
            <span>{modo === 'entreno' ? 'Gasto real sin el entreno' : 'Gasto real estimado'}</span>
            <strong>{formatoNumero(r.tdeeReal)} kcal</strong>
          </div>
        )}
        {r.tdeeSuavizado !== undefined && r.tdeeReal !== undefined && Math.round(r.tdeeSuavizado) !== Math.round(r.tdeeReal) && (
          <div className="fila">
            <span>Suavizado con la semana anterior</span>
            <strong>{formatoNumero(r.tdeeSuavizado)} kcal</strong>
          </div>
        )}
        <p className="pie">Gasto real = lo que comes de media − lo que cambia tu tendencia de peso × 7.700 kcal/kg. Solo cuentan los días completos.</p>
      </section>

      {r.faltan.length > 0 ? (
        <section className="tarjeta">
          <h2>Aún no puedo proponer</h2>
          <p className="sub">Hacen falta al menos {MIN_DIAS_VALIDOS_7} días completos en la última semana y {MIN_PESAJES_14} pesajes en 14 días. Ahora: {r.faltan.join(' y ')}.</p>
          <button className="boton boton-secundario" onClick={() => decidir('saltar')}>
            Saltar esta semana
          </button>
        </section>
      ) : (
        p !== undefined &&
        nuevo && (
          <section className="tarjeta">
            <h2>Propuesta</h2>
            <p>
              {formatoNumero(datos.objetivo.kcal)} kcal → <strong>{formatoNumero(p)} kcal</strong>
              <span className="sub">
                {' '}
                ({p - datos.objetivo.kcal >= 0 ? '+' : '−'}
                {formatoNumero(Math.abs(p - datos.objetivo.kcal))})
              </span>
            </p>
            <p className="sub">
              P {formatoNumero(nuevo.proteina)} g · C {formatoNumero(nuevo.carbohidratos)} g · G {formatoNumero(nuevo.grasa)} g. La proteína y la grasa no cambian; la diferencia va a los carbohidratos.
            </p>
            {r.limitada === 'cambio maximo' && <p className="pie">Limitado a ±{CAMBIO_MAX_SEMANA} kcal por semana para ir poco a poco.</p>}
            {r.limitada === 'basal' && <p className="pie">No baja de tu metabolismo basal.</p>}
            {modo === 'entreno' && <p className="pie">Es tu objetivo base: los días con entreno se sigue sumando lo que gastes.</p>}
            <button className="boton" onClick={() => decidir('aceptar')}>
              Aceptar {formatoNumero(p)} kcal
            </button>
            <button className="boton boton-secundario" onClick={() => decidir('mantener')}>
              Mantener {formatoNumero(datos.objetivo.kcal)} kcal
            </button>
            <button className="boton boton-secundario" onClick={() => decidir('saltar')}>
              Saltar esta semana
            </button>
            <p className="pie">Salta la semana si fue rara (viaje, enfermedad, fiestas): no cambia nada.</p>
          </section>
        )
      )}

      <section className="tarjeta">
        <h2>Días de la ventana</h2>
        <p className="sub">Marca como incompleto un día que no apuntaste entero: no contará en la revisión.</p>
        {[...r.dias].reverse().map((d) => (
          <FilaDia key={d.fecha} d={d} hoy={hoy} />
        ))}
      </section>

      {dia !== undefined && (
        <section className="tarjeta">
          <h2>Día de la revisión</h2>
          <Segmentado opciones={DIAS.map((t, i) => ({ id: String(i), texto: t }))} valor={String(dia)} alCambiar={(v) => guardarDiaRevision(Number(v))} />
          <p className="pie">El aviso sale en Hoy cada {NOMBRE_DIA[dia]} hasta que la hagas o la saltes.</p>
        </section>
      )}

      {historial && historial.length > 0 && (
        <section className="tarjeta">
          <h2>Revisiones anteriores</h2>
          {historial.slice(0, 8).map((c) => (
            <div key={c.id} className="fila">
              <span>{corta(c.fecha)}</span>
              <span className="sub">
                {c.tdeeReal !== undefined ? `gasto ${formatoNumero(c.tdeeReal)} · ` : ''}
                {c.propuestaKcal !== undefined ? `propuesta ${formatoNumero(c.propuestaKcal)} · ` : ''}
                {DECISION[c.decision]}
              </span>
            </div>
          ))}
        </section>
      )}
    </main>
  )
}

const MOTIVO: Record<NonNullable<DiaValidado['motivo']>, string> = {
  'sin registros': 'sin registros',
  'marcado incompleto': 'incompleto',
  'por debajo del basal': 'muy pocas kcal',
  'muy por debajo de lo habitual': 'mucho menos que lo habitual',
}

function FilaDia({ d, hoy }: { d: DiaValidado; hoy: string }) {
  return (
    <div className="fila fila-dia-revision">
      <span>
        {nombreDiaCorto(d.fecha)} {corta(d.fecha)}
      </span>
      <span className="sub">
        {d.hay ? `${formatoNumero(d.kcal)} kcal` : '—'} · {d.valido ? '✅' : MOTIVO[d.motivo!]}
      </span>
      {d.hay && d.fecha < hoy && (
        <label className="casilla-pequena">
          <input type="checkbox" checked={!!d.incompletoManual} onChange={(e) => marcarIncompleto(d.fecha, e.target.checked)} aria-label={`Día incompleto ${d.fecha}`} />
          incompleto
        </label>
      )}
    </div>
  )
}
