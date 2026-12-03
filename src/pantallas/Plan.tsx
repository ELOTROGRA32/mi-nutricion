/**
 * Plan del día (P-15, vista Día; fase 3, entrega 1): lo planificado por comida frente al objetivo
 * del día, con ✓ para pasarlo a comido, editar, quitar, copiar el plan a otro día y vaciarlo.
 */
import { useMemo, useState } from 'react'
import { resumirDia, type EntradaResumen } from '../core/dia'
import { etiquetaFecha, nombreDiaCorto, semanaDe, sumarDias, deISO } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { Perfil } from '../core/plan'
import { entradasDelDia, restaurarEntradas, eliminarEntradas, useConsulta } from '../db/diario'
import { historialObjetivos, leerReparto } from '../db/perfil'
import { copiarPlan, planPorDia, vaciarPlan } from '../db/planificadas'
import { planParaExportar } from '../db/chat'
import { exportarPlanMd } from '../core/chat'
import { compartirArchivo } from '../dispositivo/compartir'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { HojaDestino } from './AccionesDiario'
import { FilaEntrada, HojaEditarEntrada, useMarcarComido } from './EntradaDiario'
import { useAjusteEntreno } from './ajusteEntreno'

const plural = (n: number, s: string, p = s + 's') => `${n} ${n === 1 ? s : p}`

export default function PlanDia({
  perfil,
  hoy,
  fecha: fechaElegida,
  alCambiarFecha,
  alAnadir,
}: {
  perfil: Perfil
  hoy: string
  /** Día elegido (lo guarda el padre para volver al mismo día después de añadir). Por defecto, hoy. */
  fecha?: string
  alCambiarFecha: (f: string) => void
  alAnadir: (comidaId: string, fecha: string) => void
}) {
  const { avisar } = useAvisos()
  const marcar = useMarcarComido()
  const fecha = fechaElegida ?? hoy
  const setFecha = alCambiarFecha
  const [editando, setEditando] = useState<EntradaResumen | null>(null)
  const [copiar, setCopiar] = useState(false)
  const [pegarEn, setPegarEn] = useState<string | null>(null)
  const [exportar, setExportar] = useState(false)
  const semana = semanaDe(fecha)
  const porDia = useConsulta(() => planPorDia(semana[0], semana[6]), [semana[0]])
  const historial = useConsulta(() => historialObjetivos(), [])
  const reparto = useConsulta(() => leerReparto(), [])
  const entradas = useConsulta(() => entradasDelDia(fecha), [fecha])
  const { ajustar } = useAjusteEntreno(semana[0], semana[6], perfil.modoEntreno)
  const objetivo = useMemo(() => ajustar(fecha, historial?.find((o) => o.vigenteDesde <= fecha)), [ajustar, historial, fecha])

  const planificadas = useMemo(() => (entradas ?? []).filter((e) => e.estado === 'planificada'), [entradas])
  const resumen = useMemo(() => {
    if (!objetivo || !reparto) return undefined
    // Se resume lo planificado como si estuviera comido, para compararlo con el objetivo de cada comida.
    return resumirDia({
      entradas: planificadas.map((e) => ({ ...e, estado: 'comida' as const })),
      objetivo,
      reparto,
      reasignacion: { activa: false, modo: 'proporcional' },
      dia: 'futuro',
      minutosAhora: 0,
    })
  }, [planificadas, objetivo, reparto])

  const pegar = async (destino: string, modo: 'anadir' | 'sustituir') => {
    const r = await copiarPlan(fecha, destino, modo)
    setPegarEn(null)
    avisar(`Plan copiado a ${etiquetaFecha(destino, hoy)} (${plural(r.nuevas.length, 'alimento')})`, async () => {
      await eliminarEntradas(r.nuevas)
      await restaurarEntradas(r.borradas)
    })
  }

  return (
    <>
      <section className="tarjeta">
        <div className="comida-cabecera">
          <h2>Plan</h2>
          <div className="hoy-acciones">
            {fecha !== hoy && (
              <button className="enlace" onClick={() => setFecha(hoy)}>
                Ir a hoy
              </button>
            )}
          </div>
        </div>
        <div className="tira">
          <button className="tira-flecha" onClick={() => setFecha(sumarDias(fecha, -7))} aria-label="Semana anterior del plan">
            ‹
          </button>
          <div className="plan-semana">
            {semana.map((d) => (
              <button key={d} className={`plan-dia ${d === fecha ? 'activo' : ''}`} onClick={() => setFecha(d)} aria-label={`Plan: ${etiquetaFecha(d, hoy)}${porDia?.[d] ? `, ${formatoNumero(porDia[d].kcal)} kcal planificadas` : ''}`} aria-pressed={d === fecha}>
                <span>{nombreDiaCorto(d)}</span>
                <strong>{deISO(d).getDate()}</strong>
                <span className="sub">{porDia?.[d] ? formatoNumero(porDia[d].kcal) : '·'}</span>
              </button>
            ))}
          </div>
          <button className="tira-flecha" onClick={() => setFecha(sumarDias(fecha, 7))} aria-label="Semana siguiente del plan">
            ›
          </button>
        </div>
        <p className="sub">
          {etiquetaFecha(fecha, hoy)}
          {resumen && (
            <>
              {' '}
              · planificado {formatoNumero(resumen.consumido.kcal)} / {formatoNumero(resumen.objetivo.kcal)} kcal · P {formatoNumero(resumen.consumido.proteina)}/{formatoNumero(resumen.objetivo.proteina)} · C{' '}
              {formatoNumero(resumen.consumido.carbohidratos)}/{formatoNumero(resumen.objetivo.carbohidratos)} · G {formatoNumero(resumen.consumido.grasa)}/{formatoNumero(resumen.objetivo.grasa)}
            </>
          )}
        </p>
        {planificadas.length === 0 && (
          <p className="pie">
            Nada planificado para este día. Pulsa ＋ en una comida, o en Hoy: ⋯ de una comida → «Planificar en otro día…». Lo planificado sale en Hoy en gris y no suma hasta que lo marcas con ✓.
          </p>
        )}
      </section>

      {resumen?.comidas.map((c) => (
        <section key={c.id} className="tarjeta comida">
          <div className="comida-cabecera">
            <div>
              <h2>{c.nombre}</h2>
              <div className="sub">
                {formatoNumero(c.consumido.kcal)} / {formatoNumero(c.objetivoOriginal.kcal)} kcal · P {formatoNumero(c.consumido.proteina)} · C {formatoNumero(c.consumido.carbohidratos)} · G{' '}
                {formatoNumero(c.consumido.grasa)}
              </div>
            </div>
            <div className="comida-botones">
              <button className="comida-anadir" onClick={() => alAnadir(c.id, fecha)} aria-label={`Planificar en ${c.nombre}`}>
                ＋
              </button>
            </div>
          </div>
          {c.entradas.map((e) => {
            const original = planificadas.find((p) => p.id === e.id) ?? e
            return (
              <FilaEntrada
                key={e.id}
                e={original}
                alTocar={() => setEditando(original)}
                alMarcar={fecha <= hoy ? () => marcar([e.id], `Comido: ${e.nombre}`) : undefined}
              />
            )
          })}
        </section>
      ))}

      {planificadas.length > 0 && (
        <section className="tarjeta">
          <button className="boton boton-secundario" onClick={() => setCopiar(true)}>
            Copiar este plan a otro día…
          </button>
          <button
            className="boton boton-peligro"
            onClick={async () => {
              const ids = await vaciarPlan(fecha)
              avisar(`Plan de ${etiquetaFecha(fecha, hoy).toLowerCase()} vaciado (${plural(ids.length, 'alimento')})`, () => restaurarEntradas(ids))
            }}
          >
            Vaciar el plan de este día
          </button>
        </section>
      )}
      {(planificadas.length > 0 || Object.keys(porDia ?? {}).length > 0) && (
        <button className="boton boton-secundario" onClick={() => setExportar(true)}>
          📤 Exportar plan a .md…
        </button>
      )}
      <HojaExportarPlan abierta={exportar} fecha={fecha} semana={semana} alCerrar={() => setExportar(false)} />

      {reparto && <HojaEditarEntrada e={editando} reparto={reparto} alCerrar={() => setEditando(null)} />}
      {reparto && (
        <HojaDestino
          abierta={copiar}
          titulo="Copiar el plan"
          sinComida
          atajos={[1, 2, 7]}
          inicial={{ fecha: sumarDias(fecha, 1), comidaId: reparto[0]?.id ?? '' }}
          hoy={hoy}
          reparto={reparto}
          alCerrar={() => setCopiar(false)}
          alElegir={async (d) => {
            setCopiar(false)
            if (d.fecha === fecha) return
            const ya = (await planPorDia(d.fecha, d.fecha))[d.fecha]
            if (ya) setPegarEn(d.fecha)
            else await pegar(d.fecha, 'anadir')
          }}
        />
      )}
      <HojaInferior abierta={pegarEn !== null} titulo={pegarEn ? `${etiquetaFecha(pegarEn, hoy)} ya tiene plan` : ''} alCerrar={() => setPegarEn(null)}>
        <p className="sub">Lo que ya hayas comido ese día no se toca.</p>
        <button className="boton" onClick={() => pegarEn && pegar(pegarEn, 'sustituir')}>
          Sustituir su plan
        </button>
        <button className="boton boton-secundario" onClick={() => pegarEn && pegar(pegarEn, 'anadir')}>
          Añadir al que tiene
        </button>
      </HojaInferior>
    </>
  )
}

/** Exportar lo planificado de un día o de un rango a .md (IMP-04): se puede editar fuera y volver a importar. */
function HojaExportarPlan({ abierta, fecha, semana, alCerrar }: { abierta: boolean; fecha: string; semana: string[]; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [rango, setRango] = useState<{ desde: string; hasta: string } | null>(null)
  const { desde, hasta } = rango ?? { desde: fecha, hasta: fecha }
  const porDia = useConsulta(() => (desde <= hasta ? planPorDia(desde, hasta) : Promise.resolve({})), [desde, hasta])
  const dias = Object.keys(porDia ?? {}).length
  const cerrar = () => {
    setRango(null)
    alCerrar()
  }
  const exportarMd = async () => {
    const md = exportarPlanMd({ nombre: desde === hasta ? `Plan del ${desde}` : `Plan del ${desde} al ${hasta}`, dias: await planParaExportar(desde, hasta) })
    const r = await compartirArchivo(md, desde === hasta ? `plan-${desde}.md` : `plan-${desde}-a-${hasta}.md`, 'text/markdown')
    if (r !== 'cancelado') {
      avisar(r === 'descargado' ? 'Plan descargado' : 'Plan exportado')
      cerrar()
    }
  }
  return (
    <HojaInferior abierta={abierta} titulo="Exportar el plan" alCerrar={cerrar}>
      <div className="atajos-fecha">
        <button className={`chip ${desde === fecha && hasta === fecha ? 'activo' : ''}`} onClick={() => setRango({ desde: fecha, hasta: fecha })}>
          Este día
        </button>
        <button className={`chip ${desde === semana[0] && hasta === semana[6] ? 'activo' : ''}`} onClick={() => setRango({ desde: semana[0], hasta: semana[6] })}>
          Esta semana
        </button>
        <button className={`chip ${desde === fecha && hasta === sumarDias(fecha, 6) ? 'activo' : ''}`} onClick={() => setRango({ desde: fecha, hasta: sumarDias(fecha, 6) })}>
          7 días desde este
        </button>
      </div>
      <label className="campo-grupo">
        <span className="campo-etiqueta">Desde</span>
        <input type="date" value={desde} onChange={(e) => e.target.value && setRango({ desde: e.target.value, hasta: hasta < e.target.value ? e.target.value : hasta })} />
      </label>
      <label className="campo-grupo">
        <span className="campo-etiqueta">Hasta</span>
        <input type="date" value={hasta} min={desde} onChange={(e) => e.target.value && setRango({ desde, hasta: e.target.value })} />
      </label>
      <p className="sub">
        {dias ? `${plural(dias, 'día')} con plan. ` : 'No hay nada planificado en esas fechas. '}
        El archivo lleva las kcal y los macros de cada alimento, comida y día, y se puede volver a importar tal cual (también editado por ti o por tu chat).
      </p>
      <button className="boton" disabled={!dias} onClick={exportarMd}>
        Exportar {dias ? plural(dias, 'día') : ''}
      </button>
    </HojaInferior>
  )
}
