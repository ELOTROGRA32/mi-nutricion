/**
 * Entrenamiento, entrega 1 de la fase 2: registrar fútbol (P-32), cardio (P-31) y fuerza por duración,
 * el bloque «Entreno de hoy» de P-02 y la pestaña Entreno (P-27, versión inicial).
 */
import { useEffect, useState } from 'react'
import {
  CARDIO,
  FUENTE_METS,
  MET_FUERZA,
  MET_FUTBOL,
  cargaSesion,
  kcalNetas,
  metDeSesion,
  nombreSesion,
  ritmoMinKm,
  velocidadKmh,
  type Intensidad,
  type IntensidadFuerza,
  type ModalidadFutbol,
  type SubtipoCardio,
  type TipoSesion,
} from '../core/entreno'
import { deISO, etiquetaFecha, nombreMes, semanaDe, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { ModoEntreno } from '../core/objetivos'
import type { SesionEntreno } from '../db/db'
import { useConsulta } from '../db/diario'
import { actualizarSesion, eliminarSesion, leerFactor, pesoParaFecha, registrarSesion, restaurarSesion, sesionesDelDia, sesionesEnRango, type NuevaSesion } from '../db/entreno'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { Campo, CampoNumero, OpcionesTarjeta, Segmentado } from '../ui/formulario'

const ICONO: Record<TipoSesion, string> = { futbol: '⚽', cardio: '🏃', fuerza: '🏋️' }

export function detalleSesion(s: SesionEntreno): string {
  const partes = [`${s.minutos} min`]
  if (s.distanciaKm) {
    partes.push(`${s.distanciaKm.toLocaleString('es-ES', { maximumFractionDigits: 2 })} km`)
    const r = ritmoMinKm(s.distanciaKm, s.minutos)
    if (r && (s.subtipo === 'correr' || s.subtipo === 'caminar')) partes.push(`${Math.floor(r)}:${String(Math.round((r % 1) * 60)).padStart(2, '0')} min/km`)
  }
  if (s.tipo === 'fuerza' && s.intensidad) partes.push(MET_FUERZA[s.intensidad as IntensidadFuerza]?.nombre.toLowerCase())
  if (s.tipo === 'cardio' && !s.distanciaKm && s.intensidad) partes.push(s.intensidad)
  if (s.rpe) partes.push(`esfuerzo ${s.rpe}/10`)
  return partes.join(' · ')
}

function FilaSesion({ s, alTocar }: { s: SesionEntreno; alTocar: () => void }) {
  return (
    <button className="entrada fila-sesion" onClick={alTocar}>
      <span className="entrada-fila">
        <span className="entrada-nombre">
          {ICONO[s.tipo]} {nombreSesion(s)}
        </span>
        <strong>{formatoNumero(s.kcalNetas)} kcal</strong>
      </span>
      <span className="sub">{detalleSesion(s)}</span>
    </button>
  )
}

/** Texto del efecto en el objetivo según el modo. */
function efecto(kcal: number, modo: ModoEntreno, factor: number): string {
  if (kcal <= 0) return ''
  return modo === 'entreno'
    ? `+${formatoNumero(kcal * factor)} kcal a tu objetivo (${Math.round(factor * 100)} %), en carbohidratos`
    : 'Solo informativo: en el modo «fijo» tu objetivo ya incluye el ejercicio habitual'
}

// ── Hoja para registrar o editar una sesión ────────────────────────────────

interface Borrador {
  tipo: TipoSesion
  modalidad: ModalidadFutbol
  subtipo: SubtipoCardio
  intensidadCardio: Intensidad
  intensidadFuerza: IntensidadFuerza
  minutos?: number
  distanciaKm?: number
  rpe?: number
}

function borradorDe(s?: SesionEntreno, tipo: TipoSesion = 'futbol'): Borrador {
  return {
    tipo: s?.tipo ?? tipo,
    modalidad: s?.modalidad ?? 'partido',
    subtipo: (s?.tipo === 'cardio' ? (s.subtipo as SubtipoCardio) : undefined) ?? 'correr',
    intensidadCardio: (s?.tipo === 'cardio' ? (s.intensidad as Intensidad) : undefined) ?? 'moderada',
    intensidadFuerza: (s?.tipo === 'fuerza' ? (s.intensidad as IntensidadFuerza) : undefined) ?? 'moderada',
    minutos: s?.minutos ?? (tipo === 'futbol' || s?.tipo === 'futbol' ? 90 : 60),
    distanciaKm: s?.distanciaKm,
    rpe: s?.rpe,
  }
}

function aSesion(b: Borrador, fecha: string): NuevaSesion {
  return {
    fecha,
    tipo: b.tipo,
    minutos: b.minutos ?? 0,
    modalidad: b.modalidad,
    subtipo: b.subtipo,
    intensidad: b.tipo === 'fuerza' ? b.intensidadFuerza : b.intensidadCardio,
    distanciaKm: b.tipo === 'cardio' && CARDIO[b.subtipo].conDistancia ? b.distanciaKm : undefined,
    rpe: b.tipo === 'futbol' ? b.rpe : undefined,
  }
}

export function HojaSesion({
  abierta,
  fecha,
  sesion,
  tipoInicial,
  modo,
  alCerrar,
}: {
  abierta: boolean
  fecha: string
  sesion?: SesionEntreno
  tipoInicial?: TipoSesion
  modo: ModoEntreno
  alCerrar: () => void
}) {
  const { avisar } = useAvisos()
  const [b, setB] = useState<Borrador>(() => borradorDe(sesion, tipoInicial))
  const [clave, setClave] = useState(0) // reinicia los campos numéricos al cambiar de sesión
  useEffect(() => {
    if (abierta) {
      setB(borradorDe(sesion, tipoInicial))
      setClave((k) => k + 1)
    }
  }, [abierta, sesion, tipoInicial])
  const peso = useConsulta(() => pesoParaFecha(sesion?.fecha ?? fecha), [fecha, sesion?.fecha])
  const factor = useConsulta(() => leerFactor(), []) ?? 0.75
  const cambiar = (c: Partial<Borrador>) => setB((x) => ({ ...x, ...c }))

  const datos = aSesion(b, sesion?.fecha ?? fecha)
  const minutosOk = b.minutos !== undefined && b.minutos > 0 && b.minutos <= 600
  const distanciaOk = datos.distanciaKm === undefined || (datos.distanciaKm > 0 && datos.distanciaKm < 400)
  const rpeOk = b.rpe === undefined || (b.rpe >= 1 && b.rpe <= 10)
  const valido = minutosOk && distanciaOk && rpeOk
  const met = valido ? metDeSesion(datos) : undefined
  const kcal = met !== undefined && peso ? kcalNetas(met, peso, b.minutos!) : undefined
  const v = velocidadKmh(datos.distanciaKm, b.minutos ?? 0)
  const usaVelocidad = b.tipo === 'cardio' && CARDIO[b.subtipo].conDistancia && v !== undefined

  const guardar = async () => {
    try {
      if (sesion) {
        await actualizarSesion(sesion.id, datos)
        avisar('Entreno actualizado')
      } else {
        const s = await registrarSesion(datos)
        avisar(`${nombreSesion(datos)}: ${formatoNumero(s.kcalNetas)} kcal`, () => eliminarSesion(s.id))
      }
      alCerrar()
    } catch (e) {
      avisar((e as Error).message)
    }
  }

  return (
    <HojaInferior abierta={abierta} titulo={sesion ? 'Editar entreno' : 'Añadir entreno'} alCerrar={alCerrar}>
      <div key={clave}>
        {!sesion && (
          <Segmentado
            opciones={[
              { id: 'futbol', texto: '⚽ Fútbol' },
              { id: 'cardio', texto: '🏃 Cardio' },
              { id: 'fuerza', texto: '🏋️ Fuerza' },
            ]}
            valor={b.tipo}
            alCambiar={(tipo) => {
              cambiar({ tipo, minutos: tipo === 'futbol' ? 90 : 60 })
              setClave((k) => k + 1)
            }}
          />
        )}

        {b.tipo === 'futbol' && (
          <Campo etiqueta="Tipo" grupo>
            <Segmentado
              opciones={(Object.keys(MET_FUTBOL) as ModalidadFutbol[]).map((id) => ({ id, texto: MET_FUTBOL[id].nombre }))}
              valor={b.modalidad}
              alCambiar={(modalidad) => cambiar({ modalidad })}
            />
          </Campo>
        )}

        {b.tipo === 'cardio' && (
          <Campo etiqueta="Actividad" grupo>
            <div className="chips-actividad">
              {(Object.keys(CARDIO) as SubtipoCardio[]).map((id) => (
                <button key={id} type="button" className={`chip ${b.subtipo === id ? 'activa' : ''}`} aria-pressed={b.subtipo === id} onClick={() => cambiar({ subtipo: id })}>
                  {CARDIO[id].nombre}
                </button>
              ))}
            </div>
          </Campo>
        )}

        <CampoNumero
          etiqueta={b.tipo === 'futbol' ? 'Minutos jugados' : 'Duración'}
          unidad="min"
          valor={b.minutos}
          alCambiar={(minutos) => cambiar({ minutos })}
          error={b.minutos !== undefined && !minutosOk ? 'Entre 1 y 600 minutos' : undefined}
          ayuda={b.tipo === 'futbol' ? 'Los que jugaste de verdad, no los de la convocatoria' : undefined}
        />

        {b.tipo === 'cardio' && CARDIO[b.subtipo].conDistancia && (
          <CampoNumero
            etiqueta="Distancia (opcional)"
            unidad="km"
            valor={b.distanciaKm}
            alCambiar={(distanciaKm) => cambiar({ distanciaKm })}
            error={!distanciaOk ? 'Distancia no válida' : undefined}
            ayuda={usaVelocidad ? `${formatoNumero(v!, 1)} km/h: el gasto se calcula con tu velocidad` : 'Con la distancia, el gasto se calcula por tu velocidad'}
          />
        )}

        {b.tipo === 'cardio' && !usaVelocidad && (
          <Campo etiqueta="Intensidad" grupo>
            <Segmentado
              opciones={[
                { id: 'suave', texto: 'Suave' },
                { id: 'moderada', texto: 'Moderada' },
                { id: 'intensa', texto: 'Intensa' },
              ]}
              valor={b.intensidadCardio}
              alCambiar={(intensidadCardio) => cambiar({ intensidadCardio })}
            />
          </Campo>
        )}

        {b.tipo === 'fuerza' && (
          <Campo etiqueta="Intensidad" grupo>
            <OpcionesTarjeta
              opciones={(Object.keys(MET_FUERZA) as IntensidadFuerza[]).map((id) => ({ id, titulo: MET_FUERZA[id].nombre, descripcion: MET_FUERZA[id].descripcion }))}
              valor={b.intensidadFuerza}
              alCambiar={(intensidadFuerza) => cambiar({ intensidadFuerza })}
            />
          </Campo>
        )}

        {b.tipo === 'futbol' && (
          <CampoNumero
            etiqueta="Esfuerzo percibido (opcional, 1–10)"
            valor={b.rpe}
            alCambiar={(rpe) => cambiar({ rpe })}
            error={!rpeOk ? 'De 1 a 10' : undefined}
            ayuda={b.rpe && rpeOk && minutosOk ? `Carga de la sesión: ${formatoNumero(cargaSesion(b.rpe, b.minutos!)!)}` : undefined}
          />
        )}
      </div>

      <div className="tarjeta-interior resumen-sesion">
        <div className="fila">
          <span>Gasto del entreno</span>
          <strong>{kcal !== undefined ? `${formatoNumero(kcal)} kcal` : '—'}</strong>
        </div>
        {met !== undefined && peso && (
          <p className="sub">
            MET {formatoNumero(met, 1)} · ({formatoNumero(met, 1)} − 1) × {formatoNumero(peso, 1)} kg × {formatoNumero((b.minutos ?? 0) / 60, 2)} h
          </p>
        )}
        {kcal !== undefined && <p className="sub">{efecto(kcal, modo, factor)}</p>}
      </div>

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
      <p className="pie">{FUENTE_METS}</p>
    </HojaInferior>
  )
}

// ── Bloque «Entreno» en Hoy ────────────────────────────────────────────────

export function TarjetaEntrenoHoy({ fecha, modo, extra }: { fecha: string; modo: ModoEntreno; extra: number }) {
  const sesiones = useConsulta(() => sesionesDelDia(fecha), [fecha])
  const [hoja, setHoja] = useState<{ sesion?: SesionEntreno } | null>(null)
  if (!sesiones) return null
  const total = sesiones.reduce((s, x) => s + x.kcalNetas, 0)
  return (
    <section className="tarjeta entreno-hoy">
      <div className="comida-cabecera">
        <div>
          <h2>Entreno</h2>
          <div className="sub">
            {sesiones.length === 0
              ? 'Sin entreno este día'
              : modo === 'entreno'
                ? `${formatoNumero(total)} kcal · +${formatoNumero(extra)} kcal al objetivo`
                : `${formatoNumero(total)} kcal (informativo, modo fijo)`}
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

// ── Pestaña Entreno (P-27, versión inicial) ────────────────────────────────

export default function PantallaEntreno({ hoy, modo, alAbrirPerfil }: { hoy: string; modo: ModoEntreno; alAbrirPerfil: () => void }) {
  const [refFecha, setRefFecha] = useState(hoy)
  const semana = semanaDe(refFecha)
  const sesiones = useConsulta(() => sesionesEnRango(semana[0], semana[6]), [semana[0]])
  const factor = useConsulta(() => leerFactor(), []) ?? 0.75
  const [hoja, setHoja] = useState<{ sesion?: SesionEntreno; tipo?: TipoSesion; fecha: string } | null>(null)
  const total = sesiones?.reduce((s, x) => s + x.kcalNetas, 0) ?? 0
  const carga = sesiones?.reduce((s, x) => s + (cargaSesion(x.rpe, x.minutos) ?? 0), 0) ?? 0
  const minutos = sesiones?.reduce((s, x) => s + x.minutos, 0) ?? 0

  return (
    <>
      <section className="tarjeta">
        <h2>Entreno</h2>
        <p className="sub">Registra lo que entrenas y {modo === 'entreno' ? 'tu objetivo de ese día sube solo.' : 'verás su gasto (en el modo «fijo» no cambia tu objetivo).'}</p>
        <div className="acciones-entreno">
          <button className="boton" onClick={() => setHoja({ tipo: 'futbol', fecha: hoy })}>
            ⚽ Fútbol
          </button>
          <button className="boton" onClick={() => setHoja({ tipo: 'cardio', fecha: hoy })}>
            🏃 Cardio
          </button>
          <button className="boton" onClick={() => setHoja({ tipo: 'fuerza', fecha: hoy })}>
            🏋️ Fuerza
          </button>
        </div>
        <p className="pie">Se registra en el día de hoy. Para otro día, ve a ese día en «Hoy» y usa el bloque Entreno.</p>
      </section>

      <section className="tarjeta">
        <div className="cal-cabecera">
          <button className="enlace" onClick={() => setRefFecha(sumarDias(refFecha, -7))} aria-label="Semana anterior">
            ‹
          </button>
          <strong>
            Semana del {deISO(semana[0]).getDate()} {nombreMes(deISO(semana[0]).getMonth()).slice(0, 3).toLowerCase()}
          </strong>
          <button className="enlace" onClick={() => setRefFecha(sumarDias(refFecha, 7))} aria-label="Semana siguiente">
            ›
          </button>
        </div>
        <div className="fila">
          <span>Sesiones · minutos</span>
          <strong>
            {sesiones?.length ?? 0} · {formatoNumero(minutos)} min
          </strong>
        </div>
        <div className="fila">
          <span>Gasto de la semana</span>
          <strong>{formatoNumero(total)} kcal</strong>
        </div>
        {modo === 'entreno' && total > 0 && (
          <div className="fila">
            <span>Añadido a tus objetivos</span>
            <strong>+{formatoNumero(total * factor)} kcal</strong>
          </div>
        )}
        {carga > 0 && (
          <div className="fila">
            <span>Carga de fútbol (esfuerzo × min)</span>
            <strong>{formatoNumero(carga)}</strong>
          </div>
        )}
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
            ? `Modo «según entrenamiento»: cada día que entrenas se suma el ${Math.round(factor * 100)} % del gasto del entreno a tus calorías, todo en carbohidratos (la proteína y la grasa no cambian).`
            : 'Modo «fijo»: tu objetivo ya incluye tu ejercicio habitual, así que el gasto de cada entreno es solo informativo.'}
        </p>
        <button className="boton boton-secundario" onClick={alAbrirPerfil}>
          Cambiar el modo o el porcentaje
        </button>
        <p className="pie">Próximamente: plan semanal de entrenos y sesiones de fuerza con series y récords.</p>
      </section>

      <HojaSesion abierta={hoja !== null} fecha={hoja?.fecha ?? hoy} sesion={hoja?.sesion} tipoInicial={hoja?.tipo} modo={modo} alCerrar={() => setHoja(null)} />
    </>
  )
}
