/**
 * Estadísticas (fase 2, entrega 9; SEG-05, P-23) y rachas (SEG-08, P-38) en la pestaña «Resumen» de Progreso,
 * más el indicador de racha en Hoy. Sin rojo ni mensajes de reproche (RN-18).
 */
import { useState } from 'react'
import { enObjetivo, mediasPorMes, rachas, registrado, resumirPeriodo, topAlimentos, type DiaEstadistica, type NutrienteTop } from '../core/estadisticas'
import { deISO, lunesDe, nombreMes, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import { estadoKcal } from '../core/objetivos'
import { useConsulta } from '../db/diario'
import { datosPeriodo, diasParaRachas } from '../db/estadisticas'
import { Segmentado } from '../ui/formulario'

type Periodo = '7' | '30' | '90' | '365'
const PERIODOS: { id: Periodo; texto: string }[] = [
  { id: '7', texto: 'Semana' },
  { id: '30', texto: 'Mes' },
  { id: '90', texto: '3 meses' },
  { id: '365', texto: 'Año' },
]
const NUTRIENTES: { id: NutrienteTop; texto: string; unidad: string }[] = [
  { id: 'kcal', texto: 'kcal', unidad: 'kcal' },
  { id: 'proteina', texto: 'Prot.', unidad: 'g' },
  { id: 'carbohidratos', texto: 'Carb.', unidad: 'g' },
  { id: 'grasa', texto: 'Grasa', unidad: 'g' },
  { id: 'fibra', texto: 'Fibra', unidad: 'g' },
]
const pct = (a: number, b: number) => (b > 0 ? `${formatoNumero((a / b) * 100)} %` : '—')
const corta = (iso: string) => `${deISO(iso).getDate()} ${nombreMes(deISO(iso).getMonth()).slice(0, 3).toLowerCase()}`

export function TarjetaEstadisticas({ hoy }: { hoy: string }) {
  const [periodo, setPeriodo] = useState<Periodo>('30')
  const [nutriente, setNutriente] = useState<NutrienteTop>('kcal')
  const n = Number(periodo)
  const desde = sumarDias(hoy, -(n - 1))
  const datos = useConsulta(() => datosPeriodo(desde, hoy), [desde, hoy])
  if (!datos) return null
  const r = resumirPeriodo(datos.dias, hoy)
  const top = topAlimentos(datos.entradas, nutriente)
  const filas = periodo === '365' ? mediasPorMes(datos.dias, hoy).map((m) => ({ etiqueta: nombreMes(Number(m.mes.slice(5)) - 1).slice(0, 3), ...m })) : periodo === '7' ? [] : r.semanas.map((s) => ({ etiqueta: corta(s.desde), ...s }))
  const topeBarra = Math.max(1, ...filas.map((f) => Math.max(f.kcal ?? 0, (f.objetivo ?? 0) * 1.1)))
  const unidad = NUTRIENTES.find((x) => x.id === nutriente)!.unidad
  return (
    <section className="tarjeta" aria-label="Estadísticas">
      <h2>Estadísticas</h2>
      <Segmentado opciones={PERIODOS} valor={periodo} alCambiar={setPeriodo} />
      {r.diasRegistrados === 0 ? (
        <p className="sub">Aún no hay días registrados en este periodo (hoy no cuenta hasta que acabe).</p>
      ) : (
        <>
          <div className="fila">
            <span>Días registrados</span>
            <strong>
              {r.diasRegistrados} de {r.diasCerrados} ({pct(r.diasRegistrados, r.diasCerrados)})
            </strong>
          </div>
          <div className="fila">
            <span>Días con las kcal en rango (±10 %)</span>
            <strong>
              {r.diasEnRango} ({pct(r.diasEnRango, r.diasRegistrados)})
            </strong>
          </div>
          <div className="fila">
            <span>Días en objetivo (kcal y proteína)</span>
            <strong>
              {r.diasEnObjetivo} ({pct(r.diasEnObjetivo, r.diasRegistrados)})
            </strong>
          </div>

          {r.medias && (
            <table className="tabla-comparar tabla-estadisticas">
              <thead>
                <tr>
                  <th>Media diaria</th>
                  <th>Comido</th>
                  <th>Objetivo</th>
                  <th>%</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['Energía', 'kcal', 'kcal'],
                    ['Proteína', 'proteina', 'g'],
                    ['Carbohidratos', 'carbohidratos', 'g'],
                    ['Grasas', 'grasa', 'g'],
                    ['Fibra', 'fibra', 'g'],
                  ] as const
                ).map(([t, k, u]) => (
                  <tr key={k}>
                    <th scope="row">{t}</th>
                    <td>
                      {formatoNumero(r.medias![k])} {u}
                    </td>
                    <td>{r.objetivoMedio && r.objetivoMedio[k] ? `${formatoNumero(r.objetivoMedio[k])} ${u}` : '—'}</td>
                    <td>{r.objetivoMedio && r.objetivoMedio[k] ? pct(r.medias![k], r.objetivoMedio[k]) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="pie">Medias de los días registrados y terminados (sin los marcados como incompletos). El objetivo incluye lo sumado por tus entrenos.</p>

          {filas.length > 1 && (
            <>
              <h3>Media de kcal por {periodo === '365' ? 'mes' : 'semana'}</h3>
              {filas.map((f) => (
                <div key={f.etiqueta + (f.kcal ?? '')} className="fila-barra">
                  <span className="fila-barra-etiqueta">{f.etiqueta}</span>
                  <span className="fila-barra-pista">
                    {f.kcal !== undefined && (
                      <span className={`fila-barra-relleno estado-${f.objetivo ? estadoKcal(f.kcal, f.objetivo) : 'por_debajo'}`} style={{ width: `${(f.kcal / topeBarra) * 100}%` }} />
                    )}
                    {f.objetivo !== undefined && <span className="fila-barra-objetivo" style={{ left: `${(f.objetivo / topeBarra) * 100}%` }} />}
                  </span>
                  <span className="fila-barra-valor">{f.kcal !== undefined ? formatoNumero(f.kcal) : '—'}</span>
                </div>
              ))}
              <p className="pie">La raya es tu objetivo medio. Verde: dentro de ±10 %; ámbar: por encima; gris: por debajo.</p>
            </>
          )}

          {datos.peso && (
            <div className="fila">
              <span>Peso</span>
              <strong>
                {formatoNumero(datos.peso.inicio, 1)} → {formatoNumero(datos.peso.fin, 1)} kg
                {datos.peso.cambioTendencia !== undefined ? ` (tendencia ${datos.peso.cambioTendencia >= 0 ? '+' : '−'}${formatoNumero(Math.abs(datos.peso.cambioTendencia), 2)} kg)` : ''}
              </strong>
            </div>
          )}
          <div className="fila">
            <span>Entrenos</span>
            <strong>
              {r.entreno.sesiones} · {formatoNumero(r.entreno.kcal)} kcal contadas
            </strong>
          </div>

          <h3>Lo que más aporta</h3>
          <Segmentado opciones={NUTRIENTES.map(({ id, texto }) => ({ id, texto }))} valor={nutriente} alCambiar={setNutriente} />
          {top.length === 0 && <p className="sub">Nada en este periodo.</p>}
          <ol className="lista-top">
            {top.map((t) => (
              <li key={t.nombre}>
                <span>{t.nombre}</span>
                <span className="sub">
                  {formatoNumero(t.total)} {unidad} · {formatoNumero(t.pct)} % · {t.veces} {t.veces === 1 ? 'vez' : 'veces'}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

// ── Rachas ─────────────────────────────────────────────────────────────────

const dias = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`

export function TarjetaRachas({ hoy }: { hoy: string }) {
  const lista = useConsulta(() => diasParaRachas(hoy), [hoy])
  if (!lista || lista.length === 0) return null
  const r = rachas(lista, hoy)
  // Calendario: las últimas 12 semanas (lunes a domingo).
  const porFecha = new Map(lista.map((d) => [d.fecha, d]))
  const primerLunes = sumarDias(lunesDe(hoy), -7 * 11)
  const semanas = Array.from({ length: 12 }, (_, i) => {
    const lunes = sumarDias(primerLunes, i * 7)
    const ds = Array.from({ length: 7 }, (_, j) => sumarDias(lunes, j))
    const reg = ds.map((f) => porFecha.get(f)).filter((d): d is DiaEstadistica => !!d && d.fecha < hoy && registrado(d))
    return { lunes, ds, media: reg.length ? reg.reduce((s, d) => s + d.kcal, 0) / reg.length : undefined }
  }).filter((s) => s.ds[6] >= lista[0].fecha)
  return (
    <section className="tarjeta" aria-label="Rachas">
      <h2>Rachas</h2>
      <div className="rachas">
        <div>
          <strong className="racha-numero">{r.registro.actual}</strong>
          <span className="sub">{r.registro.actual === 1 ? 'día registrando' : 'días seguidos registrando'}</span>
          <span className="pie">mejor: {dias(r.registro.mejor)}</span>
        </div>
        <div>
          <strong className="racha-numero">{r.objetivo.actual}</strong>
          <span className="sub">{r.objetivo.actual === 1 ? 'día en objetivo' : 'días seguidos en objetivo'}</span>
          <span className="pie">mejor: {dias(r.objetivo.mejor)}</span>
        </div>
      </div>
      <div className="calendario-rachas" role="img" aria-label="Calendario de las últimas semanas">
        <div className="calendario-rachas-cabecera">
          {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l) => (
            <span key={l}>{l}</span>
          ))}
          <span>media</span>
        </div>
        {semanas.map((s) => (
          <div key={s.lunes} className="calendario-rachas-semana">
            {s.ds.map((f) => {
              const d = porFecha.get(f)
              const clase = !d || f > hoy ? 'vacio' : enObjetivo(d) ? 'objetivo' : registrado(d) ? 'registrado' : 'vacio'
              return <span key={f} className={`celda-racha ${clase}${f === hoy ? ' hoy' : ''}`} title={f} />
            })}
            <span className="sub">{s.media !== undefined ? formatoNumero(s.media) : ''}</span>
          </div>
        ))}
      </div>
      <p className="pie">Verde: día en objetivo (kcal en ±10 % y proteína ≥ 90 %). Gris: día registrado. Hoy cuenta cuando lo cumples; si aún no, la racha sigue hasta ayer.</p>
    </section>
  )
}

/** Indicador en Hoy (solo a partir de 2 días seguidos, en positivo). */
export function IndicadorRacha({ hoy }: { hoy: string }) {
  const lista = useConsulta(() => diasParaRachas(hoy), [hoy])
  if (!lista) return null
  const r = rachas(lista, hoy).registro.actual
  if (r < 2) return null
  return <p className="sub indicador-racha">🔥 {r} días seguidos registrando</p>
}
