/** Fases de objetivo (fase 2, entrega 8; SEG-07, P-26): fase actual, «Nueva fase» con resumen e historial. */
import { useState } from 'react'
import { NOMBRE_TIPO, type ResumenFase } from '../core/fases'
import { deISO, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { TipoObjetivo } from '../core/objetivos'
import { calcularObjetivo, type Perfil } from '../core/plan'
import { useConsulta } from '../db/diario'
import { calcularResumen, deshacerFase, empezarFase, faseActual, listarFases, perfilParaFase } from '../db/fases'
import { leerPerfil } from '../db/perfil'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { CampoNumero, Segmentado } from '../ui/formulario'

const RITMOS: Record<'perder' | 'ganar', number[]> = { perder: [0.25, 0.5, 0.75, 1], ganar: [0.1, 0.25, 0.5] }
const corta = (iso: string) => deISO(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
const semanas = (desde: string, hasta: string) => Math.max(0, Math.round((deISO(hasta).getTime() - deISO(desde).getTime()) / (7 * 86_400_000)))

export function TarjetaFases({ hoy, alCambiarPerfil }: { hoy: string; alCambiarPerfil: (p: Perfil) => void }) {
  const actual = useConsulta(() => faseActual(hoy), [hoy])
  const cerradas = useConsulta(() => listarFases(), [])
  const [nueva, setNueva] = useState(false)
  const [abierta, setAbierta] = useState<string>()
  if (!actual) return null
  return (
    <section className="tarjeta">
      <h2>Fase actual: {NOMBRE_TIPO[actual.tipo]}</h2>
      <p className="sub">
        Desde el {corta(actual.inicio)} ({semanas(actual.inicio, hoy)} semanas)
        {actual.tipo !== 'mantener' ? ` · ritmo ${formatoNumero(actual.ritmoPctSemana, 2)} % del peso por semana` : ''}
        {actual.pesoInicio ? ` · empezaste con ${formatoNumero(actual.pesoInicio, 1)} kg` : ''}
        {actual.pesoObjetivo ? ` · objetivo ${formatoNumero(actual.pesoObjetivo, 1)} kg` : ''}
      </p>
      <button className="boton boton-secundario" onClick={() => setNueva(true)}>
        Nueva fase
      </button>
      {cerradas && cerradas.length > 0 && (
        <>
          <h3>Fases anteriores</h3>
          {cerradas.map((f) => (
            <div key={f.id} className="entrada">
              <button className="entrada-fila enlace-fila" onClick={() => setAbierta(abierta === f.id ? undefined : f.id)} aria-expanded={abierta === f.id}>
                <span className="entrada-nombre">{NOMBRE_TIPO[f.tipo]}</span>
                <span className="sub">
                  {corta(f.inicio)} – {corta(f.fin!)}
                </span>
              </button>
              {abierta === f.id && f.resumen && <Resumen r={f.resumen} />}
            </div>
          ))}
        </>
      )}
      {nueva && <HojaNuevaFase hoy={hoy} inicio={actual.inicio} tipoActual={actual.tipo} alCerrar={() => setNueva(false)} alCambiarPerfil={alCambiarPerfil} />}
    </section>
  )
}

export function Resumen({ r }: { r: ResumenFase }) {
  return (
    <div className="resumen-fase">
      {r.pesoInicio !== undefined && (
        <div className="fila">
          <span>Peso</span>
          <strong>
            {formatoNumero(r.pesoInicio, 1)} → {formatoNumero(r.pesoFin!, 1)} kg
            {r.kgPorSemana !== undefined ? ` (tendencia ${r.kgPorSemana >= 0 ? '+' : '−'}${formatoNumero(Math.abs(r.kgPorSemana), 2)} kg/sem)` : ''}
          </strong>
        </div>
      )}
      <div className="fila">
        <span>Días registrados</span>
        <strong>
          {r.diasRegistrados} de {r.dias} ({formatoNumero((r.diasRegistrados / r.dias) * 100)} %)
        </strong>
      </div>
      {r.medias && (
        <div className="fila">
          <span>Media diaria</span>
          <strong>
            {formatoNumero(r.medias.kcal)} kcal · P {formatoNumero(r.medias.proteina)} · C {formatoNumero(r.medias.carbohidratos)} · G {formatoNumero(r.medias.grasa)}
          </strong>
        </div>
      )}
      {r.objetivoMedio && (
        <div className="fila">
          <span>Objetivo medio</span>
          <strong>
            {formatoNumero(r.objetivoMedio.kcal)} kcal{r.pctEnObjetivo !== undefined ? ` · ${formatoNumero(r.pctEnObjetivo)} % de días en objetivo` : ''}
          </strong>
        </div>
      )}
      {r.tdeeReal !== undefined && (
        <div className="fila">
          <span>Gasto real medio</span>
          <strong>{formatoNumero(r.tdeeReal)} kcal</strong>
        </div>
      )}
      <div className="fila">
        <span>Entrenos</span>
        <strong>
          {r.entrenos.sesiones} · {formatoNumero(r.entrenos.kcal)} kcal contadas
        </strong>
      </div>
      {r.top.length > 0 && <p className="sub">Lo que más aportó: {r.top.map((t) => `${t.nombre} (${formatoNumero(t.kcal)} kcal)`).join(', ')}.</p>}
    </div>
  )
}

function HojaNuevaFase({ hoy, inicio, tipoActual, alCerrar, alCambiarPerfil }: { hoy: string; inicio: string; tipoActual: TipoObjetivo; alCerrar: () => void; alCambiarPerfil: (p: Perfil) => void }) {
  const { avisar } = useAvisos()
  const [tipo, setTipo] = useState<TipoObjetivo>(tipoActual === 'perder' ? 'mantener' : 'perder')
  const [ritmo, setRitmo] = useState(0.5)
  const [pesoObj, setPesoObj] = useState<number>()
  const fin = inicio < hoy ? sumarDias(hoy, -1) : hoy
  const resumen = useConsulta(() => calcularResumen(inicio, fin), [inicio, fin])
  const ritmoValido = tipo === 'mantener' ? 0 : RITMOS[tipo].includes(ritmo) ? ritmo : RITMOS[tipo][1]
  const perfil = useConsulta(() => perfilParaFase({ tipo, ritmoPctSemana: ritmoValido, pesoObjetivo: pesoObj }), [tipo, ritmoValido, pesoObj])
  const calc = perfil ? calcularObjetivo(perfil, deISO(hoy)) : undefined
  return (
    <HojaInferior abierta titulo="Nueva fase" alCerrar={alCerrar}>
      <h3>Resumen de la fase que se cierra</h3>
      {resumen ? <Resumen r={resumen} /> : <p className="sub">Calculando…</p>}
      <h3>La nueva fase</h3>
      <Segmentado
        opciones={(['perder', 'mantener', 'ganar'] as const).map((t) => ({ id: t, texto: NOMBRE_TIPO[t] }))}
        valor={tipo}
        alCambiar={(t) => setTipo(t)}
      />
      {tipo !== 'mantener' && (
        <>
          <p className="sub">Ritmo (% de tu peso por semana)</p>
          <Segmentado opciones={RITMOS[tipo].map((v) => ({ id: String(v), texto: `${formatoNumero(v, 2)} %` }))} valor={String(ritmoValido)} alCambiar={(v) => setRitmo(Number(v))} />
          <CampoNumero etiqueta="Peso objetivo (opcional)" unidad="kg" valor={pesoObj} alCambiar={setPesoObj} />
        </>
      )}
      {calc && perfil && (
        <p>
          Nuevo objetivo: <strong>{formatoNumero(calc.macros.kcal)} kcal</strong>
          <span className="sub">
            {' '}
            · P {formatoNumero(calc.macros.proteina)} · C {formatoNumero(calc.macros.carbohidratos)} · G {formatoNumero(calc.macros.grasa)} (calculado con {formatoNumero(perfil.pesoKg, 1)} kg)
          </span>
        </p>
      )}
      {calc?.avisos
        .filter((a) => !a.startsWith('Modo'))
        .map((a) => (
          <p key={a} className="aviso">
            {a}
          </p>
        ))}
      <p className="pie">La fase actual se cierra con este resumen y el objetivo se recalcula con la fórmula; la revisión semanal lo irá ajustando a tu gasto real.</p>
      <button
        className="boton"
        disabled={!calc}
        onClick={async () => {
          const u = await empezarFase({ tipo, ritmoPctSemana: ritmoValido, pesoObjetivo: pesoObj }, hoy)
          const p = await leerPerfil()
          if (p) alCambiarPerfil(p)
          avisar(`Nueva fase: ${NOMBRE_TIPO[tipo]} · ${formatoNumero(calc!.macros.kcal)} kcal`, async () => {
            await deshacerFase(u)
            const previo = await leerPerfil()
            if (previo) alCambiarPerfil(previo)
          })
          alCerrar()
        }}
      >
        Empezar fase
      </button>
    </HojaInferior>
  )
}
