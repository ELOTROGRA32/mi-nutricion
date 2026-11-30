/**
 * Pasos diarios (entrega 11): anotar los pasos de cada día, objetivo de pasos
 * y gráfica de barras por día con la línea del objetivo (un solo eje).
 */
import { useEffect, useState } from 'react'
import { deISO, etiquetaFecha, nombreDiaCorto, nombreMes, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import { useConsulta } from '../db/diario'
import { deshacerPasos, eliminarPasos, guardarObjetivoPasos, objetivoPasos, pasosDelDia, pasosEntre, registrarPasos, restaurarPasos, validarPasos } from '../db/pasos'
import { HojaInferior, useAvisos } from '../ui/componentes'

const fechaCorta = (iso: string) => `${deISO(iso).getDate()} ${nombreMes(deISO(iso).getMonth()).slice(0, 3).toLowerCase()}`
/** 8.500 (con punto de miles también en números de 4 cifras). */
const miles = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const pasosTexto = (n: number) => `${miles(n)} pasos`
/** Acepta «8.500», «8 500» o «8500». */
const leerPasos = (t: string): number | undefined => {
  const limpio = t.replace(/[.\s]/g, '')
  return /^\d+$/.test(limpio) ? Number(limpio) : undefined
}

/** Hoja para anotar (o corregir) los pasos de un día. */
export function HojaPasos({ fecha, hoy, alCerrar }: { fecha: string | null; hoy: string; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [texto, setTexto] = useState('')
  const [existe, setExiste] = useState<number>()
  useEffect(() => {
    if (!fecha) return
    let vigente = true
    pasosDelDia(fecha).then((v) => {
      if (!vigente) return
      setExiste(v)
      setTexto(v !== undefined ? String(v) : '')
    })
    return () => {
      vigente = false
    }
  }, [fecha])
  const valor = leerPasos(texto)
  const error = texto.trim() ? validarPasos(valor) : undefined

  return (
    <HojaInferior abierta={fecha !== null} titulo={fecha ? `Pasos · ${etiquetaFecha(fecha, hoy)}` : undefined} alCerrar={alCerrar}>
      {fecha && (
        <>
          <span className="campo-con-unidad">
            <input className="campo cantidad" inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Pasos del día" autoFocus />
            <span className="unidad">pasos</span>
          </span>
          {error && <p className="campo-error">{error}</p>}
          <p className="pie">Míralos en la app Salud del iPhone (Explorar → Actividad → Pasos) y apúntalos al final del día.</p>
          <button
            className="boton"
            disabled={validarPasos(valor) !== undefined}
            onClick={async () => {
              const anterior = await registrarPasos(fecha, valor!)
              avisar(`Guardado: ${pasosTexto(valor!)}`, () => deshacerPasos(fecha, anterior))
              alCerrar()
            }}
          >
            Guardar
          </button>
          {existe !== undefined && (
            <button
              className="boton boton-peligro"
              onClick={async () => {
                await eliminarPasos(fecha)
                avisar(`Pasos eliminados (${pasosTexto(existe)})`, () => restaurarPasos(fecha))
                alCerrar()
              }}
            >
              Eliminar
            </button>
          )}
        </>
      )}
    </HojaInferior>
  )
}

function EditorObjetivo({ objetivo }: { objetivo: number }) {
  const { avisar } = useAvisos()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState(String(objetivo))
  const valor = leerPasos(texto)
  if (!abierto)
    return (
      <p className="sub">
        Objetivo: {pasosTexto(objetivo)} al día ·{' '}
        <button
          className="enlace"
          onClick={() => {
            setTexto(String(objetivo))
            setAbierto(true)
          }}
        >
          Cambiar objetivo
        </button>
      </p>
    )
  const valido = valor !== undefined && valor >= 1000 && valor <= 50000
  return (
    <div className="fila-objetivo-pasos">
      <span className="campo-con-unidad">
        <input className="campo" inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Objetivo de pasos al día" />
        <span className="unidad">pasos</span>
      </span>
      <button
        className="chip activo"
        disabled={!valido}
        onClick={async () => {
          await guardarObjetivoPasos(valor!)
          setAbierto(false)
          avisar(`Objetivo: ${pasosTexto(valor!)} al día`)
        }}
      >
        Guardar
      </button>
      {!valido && <p className="campo-error">Entre 1.000 y 50.000 pasos</p>}
    </div>
  )
}

const W = 340
const H = 190
const M = { izq: 40, der: 8, arr: 14, aba: 24 }

/** Barras de pasos por día frente al objetivo. Hoy (en curso) más tenue. */
function GraficaPasos({ dias, datos, objetivo, hoy }: { dias: string[]; datos: Record<string, number>; objetivo: number; hoy: string }) {
  const [activo, setActivo] = useState<number>()
  const n = dias.length
  const tope = Math.max(objetivo, ...dias.map((d) => datos[d] ?? 0)) * 1.08
  const paso = tope > 20000 ? 5000 : tope > 8000 ? 2500 : 1000
  const yMax = Math.ceil(tope / paso) * paso
  const ticks = Array.from({ length: yMax / paso + 1 }, (_, i) => i * paso)
  const ancho = W - M.izq - M.der
  const alto = H - M.arr - M.aba
  const banda = ancho / n
  const anchoBarra = Math.max(4, Math.min(28, banda - 2))
  const x = (i: number) => M.izq + i * banda + banda / 2
  const y = (v: number) => M.arr + alto - (v / yMax) * alto
  const barra = (i: number, v: number) => {
    const x0 = x(i) - anchoBarra / 2
    const y0 = y(v)
    const r = Math.min(4, anchoBarra / 2, M.arr + alto - y0)
    return `M${x0},${M.arr + alto} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + anchoBarra - r} Q${x0 + anchoBarra},${y0} ${x0 + anchoBarra},${y0 + r} V${M.arr + alto} Z`
  }
  const etiquetasX = n === 7 ? dias.map((_, i) => i) : [0, 10, 20, n - 1]
  const p = activo !== undefined ? dias[activo] : undefined
  const alMover = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setActivo(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))))
  }

  return (
    <div className="grafica-peso">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Pasos de los últimos ${n} días frente al objetivo de ${pasosTexto(objetivo)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.izq} x2={W - M.der} y1={y(t)} y2={y(t)} className="rejilla" />
            <text x={M.izq - 6} y={y(t) + 4} textAnchor="end" className="eje">
              {t >= 1000 ? `${formatoNumero(t / 1000, t % 1000 ? 1 : 0)}k` : t}
            </text>
          </g>
        ))}
        {dias.map((d, i) => (datos[d] ? <path key={d} d={barra(i, datos[d])} className={`barra-dia ${activo === i ? 'activa' : ''} ${d === hoy ? 'en-curso' : ''}`} /> : null))}
        <line x1={M.izq} x2={W - M.der} y1={y(objetivo)} y2={y(objetivo)} className="linea-objetivo" />
        {etiquetasX.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="eje">
            {n === 7 ? nombreDiaCorto(dias[i]) : fechaCorta(dias[i])}
          </text>
        ))}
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
        <div className="tooltip-peso" style={{ left: `${Math.min(80, Math.max(20, (x(activo!) / W) * 100))}%` }}>
          <strong>
            {nombreDiaCorto(p)} {fechaCorta(p)}
          </strong>
          <span>{datos[p] !== undefined ? `${pasosTexto(datos[p])}${p === hoy ? ' (en curso)' : ''}` : 'sin anotar'}</span>
        </div>
      )}
      <div className="leyenda">
        <span>
          <i className="muestra-barra" /> pasos del día
        </span>
        <span>
          <i className="muestra-linea" /> objetivo
        </span>
      </div>
    </div>
  )
}

/** Pestaña «Pasos» de Progreso. */
export default function TarjetaPasos({ hoy }: { hoy: string }) {
  const [periodo, setPeriodo] = useState<7 | 30>(7)
  const [hoja, setHoja] = useState<string | null>(null)
  const desde = sumarDias(hoy, -29)
  const datos = useConsulta(() => pasosEntre(desde, hoy), [desde, hoy])
  const objetivo = useConsulta(() => objetivoPasos(), [])
  if (!datos || objetivo === undefined) return null

  const dias = Array.from({ length: periodo }, (_, i) => sumarDias(hoy, -(periodo - 1) + i))
  const completos = dias.filter((d) => d !== hoy && datos[d] !== undefined)
  const media = completos.length ? completos.reduce((s, d) => s + datos[d], 0) / completos.length : undefined
  const cumplidos = completos.filter((d) => datos[d] >= objetivo).length
  const deHoy = datos[hoy]
  const ultimos7 = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, -i))

  return (
    <>
      <section className="tarjeta">
        <div className="tarjeta-cabecera">
          <h2>Pasos de hoy</h2>
          <button className="chip" onClick={() => setHoja(hoy)}>
            {deHoy !== undefined ? 'Cambiar' : '👟 Anotar'}
          </button>
        </div>
        <div className="grande">{deHoy !== undefined ? miles(deHoy) : '—'}</div>
        <div className="barra-macro-fondo" aria-hidden="true">
          <div className="barra-macro-relleno" style={{ width: `${Math.min(100, ((deHoy ?? 0) / objetivo) * 100)}%` }} />
        </div>
        <p className="sub">
          {deHoy === undefined
            ? 'Aún no has anotado los pasos de hoy'
            : deHoy >= objetivo
              ? `✓ Objetivo cumplido (${miles(objetivo)})`
              : `Te faltan ${miles(objetivo - deHoy)} para tu objetivo`}
        </p>
        <EditorObjetivo objetivo={objetivo} />
      </section>

      <section className="tarjeta">
        <h2>Pasos por día</h2>
        <div className="atajos-fecha" role="group" aria-label="Periodo de pasos">
          {([7, 30] as const).map((n) => (
            <button key={n} className={`chip ${periodo === n ? 'activo' : ''}`} aria-pressed={periodo === n} onClick={() => setPeriodo(n)}>
              {n} días
            </button>
          ))}
        </div>
        <div className="peso-resumen">
          <div>
            <div className="grande">{media === undefined ? '—' : miles(Math.round(media))}</div>
            <div className="sub">media al día{completos.length === 0 ? ' (sin días anotados)' : ''}</div>
          </div>
          <div>
            <strong>
              {cumplidos} de {completos.length}
            </strong>
            <div className="sub">días con objetivo</div>
          </div>
        </div>
        {dias.some((d) => datos[d] !== undefined) ? (
          <GraficaPasos dias={dias} datos={datos} objetivo={objetivo} hoy={hoy} />
        ) : (
          <p className="sub">Anota tus pasos unos días y aquí verás la gráfica.</p>
        )}
        <h3 className="seccion-titulo">Últimos 7 días</h3>
        {ultimos7.map((d) => (
          <button
            key={d}
            className="fila fila-boton"
            onClick={() => setHoja(d)}
            aria-label={`${etiquetaFecha(d, hoy)}: ${datos[d] !== undefined ? pasosTexto(datos[d]) : 'sin anotar'}. Tocar para ${datos[d] !== undefined ? 'cambiar' : 'anotar'}`}
          >
            <span>{etiquetaFecha(d, hoy)}</span>
            <span className={datos[d] === undefined ? 'sub' : ''}>{datos[d] !== undefined ? `${miles(datos[d])}${datos[d] >= objetivo ? ' ✓' : ''}` : 'Anotar'}</span>
          </button>
        ))}
      </section>
      <HojaPasos fecha={hoja} hoy={hoy} alCerrar={() => setHoja(null)} />
    </>
  )
}
