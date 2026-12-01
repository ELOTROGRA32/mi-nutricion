/**
 * Entrenamiento simplificado (D16): partido de fútbol, correr, bici y Speediance.
 * Hoja para registrar o editar (con las kcal editables a mano), bloque «Entreno» en Hoy y pestaña Entreno.
 */
import { useEffect, useState } from 'react'
import { ACTIVIDADES, FUENTE_METS, ORDEN_ACTIVIDADES, actividadDe, nombreSesion, ritmoMinKm, velocidadKmh, type ActividadId } from '../core/entreno'
import { deISO, etiquetaFecha, nombreMes, semanaDe, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { ModoEntreno } from '../core/objetivos'
import type { SesionEntreno } from '../db/db'
import { useConsulta } from '../db/diario'
import { actualizarSesion, eliminarSesion, estimar, kcalContadas, leerFactor, pesoParaFecha, registrarSesion, restaurarSesion, sesionesDelDia, sesionesEnRango } from '../db/entreno'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { aNumero, Campo, CampoNumero } from '../ui/formulario'

const km = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 2 })

function detalleSesion(s: SesionEntreno): string {
  const partes = [`${s.minutos} min`]
  if (s.distanciaKm) {
    partes.push(`${km(s.distanciaKm)} km`)
    const r = ritmoMinKm(s.distanciaKm, s.minutos)
    if (r && s.subtipo === 'correr') partes.push(`${Math.floor(r)}:${String(Math.round((r % 1) * 60)).padStart(2, '0')} min/km`)
  }
  if (s.kcalManual !== undefined) partes.push('kcal a mano')
  return partes.join(' · ')
}

function icono(s: SesionEntreno): string {
  const a = actividadDe(s)
  return a ? ACTIVIDADES[a].icono : '🏃'
}

function FilaSesion({ s, alTocar }: { s: SesionEntreno; alTocar: () => void }) {
  return (
    <button className="entrada fila-sesion" onClick={alTocar}>
      <span className="entrada-fila">
        <span className="entrada-nombre">
          {icono(s)} {nombreSesion(s)}
        </span>
        <strong>{formatoNumero(kcalContadas(s))} kcal</strong>
      </span>
      <span className="sub">{detalleSesion(s)}</span>
    </button>
  )
}

// ── Hoja para registrar o editar ───────────────────────────────────────────

export function HojaSesion({
  abierta,
  fecha,
  sesion,
  actividadInicial,
  modo,
  alCerrar,
}: {
  abierta: boolean
  fecha: string
  sesion?: SesionEntreno
  actividadInicial?: ActividadId
  modo: ModoEntreno
  alCerrar: () => void
}) {
  const { avisar } = useAvisos()
  const [actividad, setActividad] = useState<ActividadId>('partido')
  const [minutos, setMinutos] = useState<number | undefined>(90)
  const [distancia, setDistancia] = useState<number | undefined>()
  const [manual, setManual] = useState<string | undefined>() // texto escrito; undefined = usar la estimación
  const [clave, setClave] = useState(0)

  useEffect(() => {
    if (!abierta) return
    const a = (sesion && actividadDe(sesion)) ?? actividadInicial ?? 'partido'
    setActividad(a)
    setMinutos(sesion?.minutos ?? ACTIVIDADES[a].minutosDefecto)
    setDistancia(sesion?.distanciaKm)
    setManual(sesion?.kcalManual !== undefined ? String(sesion.kcalManual) : undefined)
    setClave((k) => k + 1)
  }, [abierta, sesion, actividadInicial])

  const peso = useConsulta(() => pesoParaFecha(sesion?.fecha ?? fecha), [fecha, sesion?.fecha])
  const factor = useConsulta(() => leerFactor(), [])
  const conDistancia = ACTIVIDADES[actividad].conDistancia
  const minutosOk = minutos !== undefined && minutos > 0 && minutos <= 600
  const distanciaOk = !conDistancia || distancia === undefined || (distancia > 0 && distancia < 400)
  const est = minutosOk && distanciaOk && peso && factor !== undefined ? estimar(actividad, minutos!, distancia, peso, factor) : undefined
  const kcalManual = manual !== undefined ? aNumero(manual) : undefined
  const manualOk = manual === undefined || (kcalManual !== undefined && kcalManual >= 0 && kcalManual <= 5000)
  const kcalFinal = manual !== undefined ? kcalManual : est?.prudentes
  const valido = minutosOk && distanciaOk && manualOk && kcalFinal !== undefined
  const v = conDistancia ? velocidadKmh(distancia, minutos ?? 0) : undefined

  const guardar = async () => {
    const datos = { fecha: sesion?.fecha ?? fecha, actividad, minutos: minutos!, distanciaKm: conDistancia ? distancia : undefined, kcalManual: manual !== undefined ? kcalManual : undefined }
    try {
      if (sesion) {
        await actualizarSesion(sesion.id, datos)
        avisar('Entreno actualizado')
      } else {
        const s = await registrarSesion(datos)
        avisar(`${ACTIVIDADES[actividad].nombre}: ${formatoNumero(kcalContadas(s))} kcal`, () => eliminarSesion(s.id))
      }
      alCerrar()
    } catch (e) {
      avisar((e as Error).message)
    }
  }

  return (
    <HojaInferior abierta={abierta} titulo={sesion ? 'Editar entreno' : 'Añadir entreno'} alCerrar={alCerrar}>
      <div className="actividades" role="radiogroup" aria-label="Actividad">
        {ORDEN_ACTIVIDADES.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={actividad === id}
            className={`actividad ${actividad === id ? 'activa' : ''}`}
            onClick={() => {
              if (id === actividad) return
              setActividad(id)
              if (!sesion) setMinutos(ACTIVIDADES[id].minutosDefecto)
              setManual(undefined)
              setClave((k) => k + 1)
            }}
          >
            <span className="actividad-icono">{ACTIVIDADES[id].icono}</span>
            {ACTIVIDADES[id].nombre}
          </button>
        ))}
      </div>

      <div key={clave}>
        <CampoNumero
          etiqueta={actividad === 'partido' ? 'Minutos jugados' : 'Duración'}
          unidad="min"
          valor={minutos}
          alCambiar={setMinutos}
          error={minutos !== undefined && !minutosOk ? 'Entre 1 y 600 minutos' : undefined}
        />
        {conDistancia && (
          <CampoNumero
            etiqueta="Distancia (opcional)"
            unidad="km"
            valor={distancia}
            alCambiar={setDistancia}
            error={!distanciaOk ? 'Distancia no válida' : undefined}
            ayuda={v !== undefined ? `${formatoNumero(v, 1)} km/h: se calcula con tu velocidad` : 'Si la pones, el cálculo usa tu velocidad'}
          />
        )}
      </div>

      <Campo
        etiqueta="kcal quemadas"
        error={!manualOk ? 'Entre 0 y 5000 kcal' : undefined}
        ayuda={
          est
            ? manual !== undefined
              ? `Puesto a mano · la estimación prudente era ${formatoNumero(est.prudentes)} kcal`
              : `Estimación prudente: cuenta el ${Math.round((factor ?? 0.75) * 100)} % de las ${formatoNumero(est.netas)} kcal calculadas, para no romper el déficit. Puedes cambiarla.`
            : undefined
        }
      >
        <span className="campo-con-unidad">
          <input className="campo" inputMode="numeric" value={manual ?? (est ? String(est.prudentes) : '')} onChange={(e) => setManual(e.target.value)} />
          <span className="unidad">kcal</span>
        </span>
      </Campo>
      {manual !== undefined && est && (
        <button className="enlace" onClick={() => setManual(undefined)}>
          Usar la estimación ({formatoNumero(est.prudentes)} kcal)
        </button>
      )}

      {kcalFinal !== undefined && manualOk && (
        <p className="sub efecto-entreno">
          {modo === 'entreno'
            ? kcalFinal > 0
              ? `+${formatoNumero(kcalFinal)} kcal a tu objetivo de ese día, en carbohidratos.`
              : 'No cambiará tu objetivo.'
            : 'Modo «fijo»: solo informativo; tu objetivo no cambia.'}
        </p>
      )}

      <button className="boton" disabled={!valido} onClick={guardar}>
        {sesion ? 'Guardar cambios' : 'Añadir entreno'}
      </button>
      {sesion && (
        <button
          className="boton boton-peligro"
          onClick={async () => {
            await eliminarSesion(sesion.id)
            alCerrar()
            avisar('Entreno eliminado', () => restaurarSesion(sesion.id))
          }}
        >
          Eliminar
        </button>
      )}
      <p className="pie">
        {ACTIVIDADES[actividad].explicacion}. {FUENTE_METS}.
      </p>
    </HojaInferior>
  )
}

// ── Bloque «Entreno» en Hoy ────────────────────────────────────────────────

export function TarjetaEntrenoHoy({ fecha, modo }: { fecha: string; modo: ModoEntreno }) {
  const sesiones = useConsulta(() => sesionesDelDia(fecha), [fecha])
  const [hoja, setHoja] = useState<{ sesion?: SesionEntreno } | null>(null)
  if (!sesiones) return null
  const total = sesiones.reduce((s, x) => s + kcalContadas(x), 0)
  return (
    <section className="tarjeta entreno-hoy">
      <div className="comida-cabecera">
        <div>
          <h2>Entreno</h2>
          <div className="sub">
            {sesiones.length === 0 ? '¿Has entrenado? Añádelo y se ajustan tus kcal' : modo === 'entreno' ? `+${formatoNumero(total)} kcal añadidas a tu objetivo` : `${formatoNumero(total)} kcal (informativo, modo fijo)`}
          </div>
        </div>
        <button className="comida-anadir" onClick={() => setHoja({})} aria-label="Añadir entreno">
          ＋
        </button>
      </div>
      {sesiones.map((s) => (
        <FilaSesion key={s.id} s={s} alTocar={() => setHoja({ sesion: s })} />
      ))}
      <HojaSesion abierta={hoja !== null} fecha={fecha} sesion={hoja?.sesion} modo={modo} alCerrar={() => setHoja(null)} />
    </section>
  )
}

// ── Pestaña Entreno ────────────────────────────────────────────────────────

export default function PantallaEntreno({ hoy, modo, alAbrirPerfil }: { hoy: string; modo: ModoEntreno; alAbrirPerfil: () => void }) {
  const [refFecha, setRefFecha] = useState(hoy)
  const semana = semanaDe(refFecha)
  const sesiones = useConsulta(() => sesionesEnRango(semana[0], semana[6]), [semana[0]])
  const [hoja, setHoja] = useState<{ sesion?: SesionEntreno; actividad?: ActividadId; fecha: string } | null>(null)
  const total = sesiones?.reduce((s, x) => s + kcalContadas(x), 0) ?? 0
  const minutos = sesiones?.reduce((s, x) => s + x.minutos, 0) ?? 0
  const dia0 = deISO(semana[0])

  return (
    <>
      <section className="tarjeta">
        <h2>¿Qué has entrenado hoy?</h2>
        <div className="actividades">
          {ORDEN_ACTIVIDADES.map((id) => (
            <button key={id} className="actividad" onClick={() => setHoja({ actividad: id, fecha: hoy })}>
              <span className="actividad-icono">{ACTIVIDADES[id].icono}</span>
              {ACTIVIDADES[id].nombre}
            </button>
          ))}
        </div>
        <p className="pie">Para otro día, ve a ese día en «Hoy» y usa el bloque Entreno.</p>
      </section>

      <section className="tarjeta">
        <div className="cal-cabecera">
          <button className="enlace" onClick={() => setRefFecha(sumarDias(refFecha, -7))} aria-label="Semana anterior">
            ‹
          </button>
          <strong>
            Semana del {dia0.getDate()} {nombreMes(dia0.getMonth()).slice(0, 3).toLowerCase()}
          </strong>
          <button className="enlace" onClick={() => setRefFecha(sumarDias(refFecha, 7))} aria-label="Semana siguiente">
            ›
          </button>
        </div>
        <div className="fila">
          <span>Entrenos · minutos</span>
          <strong>
            {sesiones?.length ?? 0} · {formatoNumero(minutos)} min
          </strong>
        </div>
        <div className="fila">
          <span>{modo === 'entreno' ? 'kcal añadidas a tus objetivos' : 'kcal de entreno (informativo)'}</span>
          <strong>{formatoNumero(total)} kcal</strong>
        </div>
        {sesiones?.length === 0 && <p className="sub">Sin entrenos esta semana.</p>}
        {semana.map((d) => {
          const del = sesiones?.filter((s) => s.fecha === d) ?? []
          if (!del.length) return null
          return (
            <div key={d}>
              <div className="seccion-titulo">{etiquetaFecha(d, hoy)}</div>
              {del.map((s) => (
                <FilaSesion key={s.id} s={s} alTocar={() => setHoja({ sesion: s, fecha: s.fecha })} />
              ))}
            </div>
          )
        })}
      </section>

      <section className="tarjeta">
        <h2>Cómo afecta a tu objetivo</h2>
        <p className="sub">
          {modo === 'entreno'
            ? 'Las kcal de cada entreno se suman a tu objetivo de ese día, todas en carbohidratos (la proteína y la grasa no cambian). La app propone una estimación prudente y tú puedes cambiarla.'
            : 'Modo «fijo»: tu objetivo ya incluye tu ejercicio habitual, así que los entrenos son solo informativos.'}
        </p>
        <button className="boton boton-secundario" onClick={alAbrirPerfil}>
          Cambiar el modo o la prudencia
        </button>
      </section>

      <HojaSesion abierta={hoja !== null} fecha={hoja?.fecha ?? hoy} sesion={hoja?.sesion} actividadInicial={hoja?.actividad} modo={modo} alCerrar={() => setHoja(null)} />
    </>
  )
}
