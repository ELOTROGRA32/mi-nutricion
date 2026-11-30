/**
 * Peso y tendencia (entrega 9): hoja para pesarse, bloque «Peso» en Hoy (SEG-01, P-02),
 * gráfica de puntos + tendencia y lista editable (P-21).
 */
import { useEffect, useMemo, useState } from 'react'
import { deISO, etiquetaFecha, nombreMes } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import { cambioSemanal, serieTendencia, validarPeso, type PuntoTendencia } from '../core/peso'
import { useConsulta } from '../db/diario'
import { deshacerPeso, eliminarPeso, listarPesos, pesoDelDia, registrarPeso, restaurarPeso, ultimoPeso } from '../db/peso'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { aNumero } from '../ui/formulario'

export const kg = (n: number) => `${formatoNumero(n, 1)} kg`
const fechaCorta = (iso: string) => `${deISO(iso).getDate()} ${nombreMes(deISO(iso).getMonth()).slice(0, 3).toLowerCase()}`

/** Hoja para registrar (o corregir) el peso de un día. */
export function HojaPeso({ fecha, hoy, alCerrar }: { fecha: string | null; hoy: string; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [texto, setTexto] = useState('')
  const [existe, setExiste] = useState<{ id: string; kg: number }>()
  useEffect(() => {
    if (!fecha) return
    let vigente = true
    Promise.all([pesoDelDia(fecha), ultimoPeso()]).then(([delDia, ultimo]) => {
      if (!vigente) return
      setExiste(delDia ? { id: delDia.id, kg: delDia.kg } : undefined)
      const v = delDia?.kg ?? ultimo?.kg
      setTexto(v !== undefined ? String(v).replace('.', ',') : '')
    })
    return () => {
      vigente = false
    }
  }, [fecha])
  const valor = aNumero(texto)
  const error = texto ? validarPeso(valor) : undefined

  return (
    <HojaInferior abierta={fecha !== null} titulo={fecha ? `Peso · ${etiquetaFecha(fecha, hoy)}` : undefined} alCerrar={alCerrar}>
      {fecha && (
        <>
          <span className="campo-con-unidad">
            <input className="campo cantidad" inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Peso en kg" autoFocus />
            <span className="unidad">kg</span>
          </span>
          {error && <p className="campo-error">{error}</p>}
          <p className="pie">Mejor siempre en las mismas condiciones: por la mañana, en ayunas y después de ir al baño.</p>
          <button
            className="boton"
            disabled={validarPeso(valor) !== undefined}
            onClick={async () => {
              const r = await registrarPeso(fecha, valor!)
              avisar(`Peso guardado: ${kg(valor!)}`, () => deshacerPeso(r))
              alCerrar()
            }}
          >
            Guardar
          </button>
          {existe && (
            <button
              className="boton boton-peligro"
              onClick={async () => {
                await eliminarPeso(existe.id)
                avisar(`Peso eliminado (${kg(existe.kg)})`, () => restaurarPeso(existe.id))
                alCerrar()
              }}
            >
              Eliminar este peso
            </button>
          )}
        </>
      )}
    </HojaInferior>
  )
}

/** Serie de tendencia hasta hoy (en vivo). */
export function useSerieTendencia(hoy: string): PuntoTendencia[] | undefined {
  const pesos = useConsulta(() => listarPesos(), [])
  return useMemo(() => (pesos ? serieTendencia(pesos, hoy) : undefined), [pesos, hoy])
}

/** Bloque «Peso» de Hoy: pesarse en 2 toques. */
export function TarjetaPesoHoy({ fecha, hoy }: { fecha: string; hoy: string }) {
  const serie = useSerieTendencia(hoy)
  const [hoja, setHoja] = useState<string | null>(null)
  if (!serie) return null
  const delDia = serie.find((p) => p.fecha === fecha)
  return (
    <section className="tarjeta peso-hoy">
      <div>
        <h2>Peso</h2>
        {delDia?.kg !== undefined ? (
          <div className="sub">
            {kg(delDia.kg)} · tendencia {kg(delDia.tendencia)}
          </div>
        ) : (
          <div className="sub">{fecha === hoy ? 'Aún no te has pesado hoy' : 'Sin peso este día'}</div>
        )}
      </div>
      <button className="chip" onClick={() => setHoja(fecha)}>
        {delDia?.kg !== undefined ? 'Cambiar' : '⚖️ Pesarme'}
      </button>
      <HojaPeso fecha={hoja} hoy={hoy} alCerrar={() => setHoja(null)} />
    </section>
  )
}

const W = 340
const H = 190
const M = { izq: 38, der: 64, arr: 12, aba: 24 }

/** Gráfica: pesajes diarios (puntos) + tendencia (línea). Un solo eje, en kg. */
export function GraficaPeso({ serie }: { serie: PuntoTendencia[] }) {
  const [activo, setActivo] = useState<number>()
  const valores = serie.flatMap((p) => (p.kg !== undefined ? [p.kg, p.tendencia] : [p.tendencia]))
  let min = Math.min(...valores)
  let max = Math.max(...valores)
  if (max - min < 1) {
    const c = (max + min) / 2
    min = c - 0.5
    max = c + 0.5
  }
  const paso = max - min > 8 ? 2 : max - min > 3 ? 1 : 0.5
  const y0 = Math.floor(min / paso) * paso
  const y1 = Math.ceil(max / paso) * paso
  const ticks: number[] = []
  for (let v = y0; v <= y1 + 1e-9; v += paso) ticks.push(Math.round(v * 10) / 10)
  const ancho = W - M.izq - M.der
  const alto = H - M.arr - M.aba
  const x = (i: number) => M.izq + (serie.length === 1 ? ancho / 2 : (i * ancho) / (serie.length - 1))
  const y = (v: number) => M.arr + alto - ((v - y0) / (y1 - y0 || 1)) * alto
  const linea = serie.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.tendencia).toFixed(1)}`).join(' ')
  const ultimo = serie[serie.length - 1]
  const etiquetasX = serie.length > 2 ? [0, Math.floor((serie.length - 1) / 2), serie.length - 1] : [0, serie.length - 1]
  const p = activo !== undefined ? serie[activo] : undefined

  const alMover = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const fx = ((e.clientX - r.left) / r.width) * ancho
    const i = Math.round((fx / ancho) * (serie.length - 1))
    setActivo(Math.max(0, Math.min(serie.length - 1, i)))
  }

  return (
    <div className="grafica-peso">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Peso: tendencia actual ${kg(ultimo.tendencia)}, ${serie.filter((s) => s.kg !== undefined).length} pesajes en el periodo`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.izq} x2={W - M.der} y1={y(t)} y2={y(t)} className="rejilla" />
            <text x={M.izq - 6} y={y(t) + 4} textAnchor="end" className="eje">
              {formatoNumero(t, paso < 1 ? 1 : 0)}
            </text>
          </g>
        ))}
        {etiquetasX.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === serie.length - 1 ? 'end' : 'middle'} className="eje">
            {fechaCorta(serie[i].fecha)}
          </text>
        ))}
        <path d={linea} className="linea-tendencia" />
        {serie.map((s, i) => (s.kg !== undefined ? <circle key={s.fecha} cx={x(i)} cy={y(s.kg)} r={4} className="punto-peso" /> : null))}
        <text x={x(serie.length - 1) + 8} y={y(ultimo.tendencia) + 4} className="etiqueta-tendencia">
          tendencia
        </text>
        {p && (
          <g pointerEvents="none">
            <line x1={x(activo!)} x2={x(activo!)} y1={M.arr} y2={M.arr + alto} className="cruz" />
            <circle cx={x(activo!)} cy={y(p.tendencia)} r={4} className="punto-tendencia" />
          </g>
        )}
        <rect
          x={M.izq}
          y={M.arr}
          width={ancho}
          height={alto}
          fill="transparent"
          onPointerDown={alMover}
          onPointerMove={alMover}
          onPointerLeave={() => setActivo(undefined)}
          style={{ touchAction: 'pan-y' }}
        />
      </svg>
      {p && (
        <div className="tooltip-peso" style={{ left: `${(x(activo!) / W) * 100}%` }}>
          <strong>{fechaCorta(p.fecha)}</strong>
          <span>{p.kg !== undefined ? kg(p.kg) : 'sin pesaje'}</span>
          <span className="sub">tendencia {kg(p.tendencia)}</span>
        </div>
      )}
    </div>
  )
}

/** Tarjeta «Peso y tendencia» de Progreso (P-21 compacta): gráfica, cambio semanal y lista. */
export function TarjetaPeso({ hoy, pesoPerfil, alAbrirPerfil }: { hoy: string; pesoPerfil: number; alAbrirPerfil: () => void }) {
  const serie = useSerieTendencia(hoy)
  const [periodo, setPeriodo] = useState<30 | 90 | 0>(30)
  const [hoja, setHoja] = useState<string | null>(null)
  const [verTodos, setVerTodos] = useState(false)
  if (!serie) return null

  const ventana = periodo === 0 ? serie : serie.slice(-periodo)
  const conPeso = ventana.filter((p) => p.kg !== undefined)
  const actual = serie[serie.length - 1]
  const cambio = cambioSemanal(serie)
  const pesajes = serie.filter((p) => p.kg !== undefined).reverse()

  return (
    <section className="tarjeta">
      <div className="tarjeta-cabecera">
        <h2>Peso y tendencia</h2>
        <button className="chip" onClick={() => setHoja(hoy)}>
          ⚖️ Pesarme
        </button>
      </div>
      {serie.length === 0 ? (
        <p className="sub">Pésate unos días (mejor por la mañana) y aquí verás tu tendencia, que suaviza las subidas y bajadas de cada día.</p>
      ) : (
        <>
          <div className="peso-resumen">
            <div>
              <div className="grande">{kg(actual.tendencia)}</div>
              <div className="sub">tendencia</div>
            </div>
            <div>
              <strong>{cambio === undefined ? '—' : `${cambio > 0 ? '+' : cambio < 0 ? '−' : ''}${formatoNumero(Math.abs(cambio), 2)} kg`}</strong>
              <div className="sub">{cambio === undefined ? 'cambio semanal (faltan días)' : 'en 7 días'}</div>
            </div>
          </div>
          <div className="atajos-fecha" role="group" aria-label="Periodo">
            {([30, 90, 0] as const).map((n) => (
              <button key={n} className={`chip ${periodo === n ? 'activo' : ''}`} aria-pressed={periodo === n} onClick={() => setPeriodo(n)}>
                {n === 0 ? 'Todo' : `${n} días`}
              </button>
            ))}
          </div>
          {conPeso.length > 0 ? <GraficaPeso serie={ventana} /> : <p className="sub">Sin pesajes en este periodo.</p>}
          {Math.abs(actual.tendencia - pesoPerfil) >= 2 && (
            <p className="pie">
              Tu objetivo se calculó con {kg(pesoPerfil)} y tu tendencia es {kg(actual.tendencia)}.{' '}
              <button className="enlace" onClick={alAbrirPerfil}>
                Recalcular en Perfil y objetivo
              </button>
            </p>
          )}
          <h3 className="seccion-titulo">Pesajes</h3>
          {(verTodos ? pesajes : pesajes.slice(0, 7)).map((p) => (
            <button key={p.fecha} className="fila fila-boton" onClick={() => setHoja(p.fecha)} aria-label={`${etiquetaFecha(p.fecha, hoy)}: ${kg(p.kg!)}. Tocar para cambiar`}>
              <span>{etiquetaFecha(p.fecha, hoy)}</span>
              <span>
                {kg(p.kg!)} <span className="sub">· tend. {formatoNumero(p.tendencia, 1)}</span>
              </span>
            </button>
          ))}
          {pesajes.length > 7 && (
            <button className="enlace" onClick={() => setVerTodos((v) => !v)}>
              {verTodos ? 'Ver menos' : `Ver los ${pesajes.length}`}
            </button>
          )}
        </>
      )}
      <HojaPeso fecha={hoja} hoy={hoy} alCerrar={() => setHoja(null)} />
    </section>
  )
}
