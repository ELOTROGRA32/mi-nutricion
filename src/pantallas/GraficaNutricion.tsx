/**
 * Gráfica de calorías o proteína por día frente al objetivo de cada día (Progreso).
 * Barras por día (un solo eje), banda del rango de kcal (±10 %, RN-18) o línea de objetivo de proteína,
 * detalle al tocar. Los días sin registros no tienen barra.
 */
import { useState } from 'react'
import { deISO, nombreDiaCorto, nombreMes, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { Objetivo } from '../db/db'
import { totalesPorDia, useConsulta } from '../db/diario'
import { historialObjetivos } from '../db/perfil'
import { useAjusteEntreno } from './ajusteEntreno'

type Medida = 'kcal' | 'proteina'
const W = 340
const H = 200
const M = { izq: 40, der: 8, arr: 14, aba: 24 }
const fechaCorta = (iso: string) => `${deISO(iso).getDate()} ${nombreMes(deISO(iso).getMonth()).slice(0, 3).toLowerCase()}`

function objetivoDelDia(historial: Objetivo[], fecha: string): Objetivo | undefined {
  return historial.find((o) => o.vigenteDesde <= fecha) // el historial viene del más reciente al más antiguo
}

export default function TarjetaNutricionDias({ hoy }: { hoy: string }) {
  const [medida, setMedida] = useState<Medida>('kcal')
  const [periodo, setPeriodo] = useState<7 | 30>(7)
  const [activo, setActivo] = useState<number>()
  const desde = sumarDias(hoy, -(periodo - 1))
  const totales = useConsulta(() => totalesPorDia(desde, hoy), [desde, hoy])
  const historial = useConsulta(() => historialObjetivos(), [])
  const { ajustar } = useAjusteEntreno(desde, hoy)
  if (!totales || !historial) return null

  const dias = Array.from({ length: periodo }, (_, i) => sumarDias(desde, i))
  const datos = dias.map((d) => {
    const o = ajustar(d, objetivoDelDia(historial, d))
    const valor = totales[d]?.[medida]
    return { fecha: d, valor, objetivo: o ? (medida === 'kcal' ? o.kcal : o.proteina) : undefined }
  })
  // Hoy está en curso: se dibuja más tenue y no cuenta en la media ni en los días en rango.
  const registrados = datos.filter((d) => d.valor !== undefined && d.fecha !== hoy)
  const hayDatos = datos.some((d) => d.valor !== undefined)
  const unidad = medida === 'kcal' ? 'kcal' : 'g'
  const tope = Math.max(...datos.map((d) => Math.max(d.valor ?? 0, (d.objetivo ?? 0) * (medida === 'kcal' ? 1.1 : 1))), 1) * 1.08
  const paso = medida === 'kcal' ? (tope > 3000 ? 1000 : 500) : tope > 200 ? 50 : 25
  const yMax = Math.ceil(tope / paso) * paso
  const ticks = Array.from({ length: yMax / paso + 1 }, (_, i) => i * paso)
  const ancho = W - M.izq - M.der
  const alto = H - M.arr - M.aba
  const banda = ancho / periodo
  const anchoBarra = Math.max(4, Math.min(28, banda - 2)) // ≥ 2 px de separación entre barras
  const x = (i: number) => M.izq + i * banda + banda / 2
  const y = (v: number) => M.arr + alto - (v / yMax) * alto
  const media = registrados.length ? registrados.reduce((s, d) => s + d.valor!, 0) / registrados.length : undefined
  const objHoy = datos[datos.length - 1].objetivo
  const enRango = registrados.filter((d) => d.objetivo && (medida === 'kcal' ? Math.abs(d.valor! - d.objetivo) <= d.objetivo * 0.1 : d.valor! >= d.objetivo * 0.9)).length
  const etiquetasX = periodo === 7 ? dias.map((_, i) => i) : [0, 10, 20, periodo - 1]
  const p = activo !== undefined ? datos[activo] : undefined

  /** Barra con las esquinas superiores redondeadas (4 px) apoyada en la base. */
  const barra = (i: number, v: number) => {
    const x0 = x(i) - anchoBarra / 2
    const y0 = y(v)
    const h = M.arr + alto - y0
    const r = Math.min(4, anchoBarra / 2, h)
    return `M${x0},${M.arr + alto} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + anchoBarra - r} Q${x0 + anchoBarra},${y0} ${x0 + anchoBarra},${y0 + r} V${M.arr + alto} Z`
  }

  // Tramos de la banda u objetivo (puede cambiar si cambiaste el objetivo dentro del periodo).
  const tramos: { i0: number; i1: number; obj: number }[] = []
  datos.forEach((d, i) => {
    if (d.objetivo === undefined) return
    const ult = tramos[tramos.length - 1]
    if (ult && ult.obj === d.objetivo && ult.i1 === i - 1) ult.i1 = i
    else tramos.push({ i0: i, i1: i, obj: d.objetivo })
  })

  const alMover = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - r.left) / r.width) * periodo)
    setActivo(Math.max(0, Math.min(periodo - 1, i)))
  }

  return (
    <section className="tarjeta">
      <h2>{medida === 'kcal' ? 'Calorías por día' : 'Proteína por día'}</h2>
      <div className="atajos-fecha" role="group" aria-label="Qué ver">
        {(['kcal', 'proteina'] as const).map((m) => (
          <button key={m} className={`chip ${medida === m ? 'activo' : ''}`} aria-pressed={medida === m} onClick={() => setMedida(m)}>
            {m === 'kcal' ? 'Calorías' : 'Proteína'}
          </button>
        ))}
        {([7, 30] as const).map((n) => (
          <button
            key={n}
            className={`chip ${periodo === n ? 'activo' : ''}`}
            aria-pressed={periodo === n}
            onClick={() => {
              setPeriodo(n)
              setActivo(undefined)
            }}
          >
            {n} días
          </button>
        ))}
      </div>
      <div className="peso-resumen">
        <div>
          <div className="grande">{media === undefined ? '—' : formatoNumero(media)}</div>
          <div className="sub">
            media {unidad}/día{registrados.length === 0 ? " (sin días completos)" : ""}{objHoy !== undefined ? ` · objetivo ${formatoNumero(objHoy)}` : ''}
          </div>
        </div>
        <div>
          <strong>
            {enRango} de {registrados.length}
          </strong>
          <div className="sub">{medida === 'kcal' ? 'días en rango' : 'días ≥ 90 % objetivo'}</div>
        </div>
      </div>
      {!hayDatos ? (
        <p className="sub">Sin registros en este periodo.</p>
      ) : (
        <div className="grafica-peso">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`${medida === 'kcal' ? 'Calorías' : 'Proteína'} de los últimos ${periodo} días: media ${media === undefined ? 'sin datos' : `${formatoNumero(media)} ${unidad}`}, ${enRango} de ${registrados.length} días en objetivo`}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.izq} x2={W - M.der} y1={y(t)} y2={y(t)} className="rejilla" />
                <text x={M.izq - 6} y={y(t) + 4} textAnchor="end" className="eje">
                  {t >= 1000 ? `${formatoNumero(t / 1000, 1)}k` : t}
                </text>
              </g>
            ))}
            {tramos.map((t) =>
              medida === 'kcal' ? (
                <rect key={`b${t.i0}`} x={M.izq + t.i0 * banda} width={(t.i1 - t.i0 + 1) * banda} y={y(t.obj * 1.1)} height={y(t.obj * 0.9) - y(t.obj * 1.1)} className="banda-objetivo" />
              ) : null,
            )}
            {datos.map((d, i) => (d.valor !== undefined && d.valor > 0 ? <path key={d.fecha} d={barra(i, d.valor)} className={`barra-dia ${activo === i ? 'activa' : ''} ${d.fecha === hoy ? 'en-curso' : ''}`} /> : null))}
            {tramos.map((t) => (
              <line key={`l${t.i0}`} x1={M.izq + t.i0 * banda} x2={M.izq + (t.i1 + 1) * banda} y1={y(t.obj)} y2={y(t.obj)} className="linea-objetivo" />
            ))}
            {etiquetasX.map((i) => (
              <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="eje">
                {periodo === 7 ? nombreDiaCorto(dias[i]) : fechaCorta(dias[i])}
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
                {nombreDiaCorto(p.fecha)} {fechaCorta(p.fecha)}
              </strong>
              <span>{p.valor !== undefined ? `${formatoNumero(p.valor)} ${unidad}${p.fecha === hoy ? ' (en curso)' : ''}` : 'sin registros'}</span>
              {p.objetivo !== undefined && <span className="sub">objetivo {formatoNumero(p.objetivo)} {unidad}</span>}
            </div>
          )}
          <div className="leyenda">
            <span>
              <i className="muestra-barra" /> {medida === 'kcal' ? 'kcal del día' : 'proteína del día'}
            </span>
            <span>
              <i className="muestra-linea" /> objetivo
            </span>
            {medida === 'kcal' && (
              <span>
                <i className="muestra-banda" /> rango ±10 %
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
