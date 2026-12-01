/**
 * Cocinado en lote (fase 2, entrega 5, REC-03): cocinar una tanda desde una receta, lotes activos en Plan
 * y en Añadir, y registrar porciones con la cantidad sugerida.
 */
import { useState } from 'react'
import { DIAS_LOTE, diasDesde, por100gLote } from '../core/lotes'
import { formatoNumero } from '../core/nutricion'
import { gramosSugeridos, pesoBase } from '../core/recetas'
import { sumarDias } from '../core/fechas'
import type { Receta } from '../db/db'
import { eliminarEntrada, useConsulta, type Destino } from '../db/diario'
import { cocinarLote, lotesActivos, reabrirLote, registrarDeLote, terminarLote, type LoteConEstado } from '../db/lotes'
import { restanteComida } from '../db/restante'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { CampoNumero, Segmentado } from '../ui/formulario'

const g = (v: number) => `${formatoNumero(v)} g`

function textoDias(fecha: string, hoy: string): string {
  const d = diasDesde(fecha, hoy)
  const quedan = DIAS_LOTE - d
  return `${d === 0 ? 'cocinado hoy' : d === 1 ? 'cocinado ayer' : `cocinado hace ${d} días`} · ${quedan <= 1 ? 'último día' : `${quedan} días más`}`
}

// ── Cocinar un lote ────────────────────────────────────────────────────────

export function HojaCocinarLote({ receta, hoy, abierta, alCerrar }: { receta: Receta; hoy: string; abierta: boolean; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [peso, setPeso] = useState<number | undefined>(receta.pesoFinalG ? Math.round(receta.pesoFinalG) : undefined)
  const [dia, setDia] = useState<'hoy' | 'ayer'>('hoy')
  const valido = peso !== undefined && peso > 0 && peso < 50000
  const p100 = valido ? por100gLote(receta, peso!) : undefined
  return (
    <HojaInferior abierta={abierta} titulo={`Cocinar ${receta.nombre}`} alCerrar={alCerrar}>
      <p className="sub">Pesa todo lo cocinado de esta tanda (la olla llena menos la olla vacía). Puede ser distinto de lo habitual{receta.pesoFinalG ? ` (${g(pesoBase(receta))})` : ''}.</p>
      <CampoNumero etiqueta="Peso cocinado de esta tanda" unidad="g" valor={peso} alCambiar={setPeso} error={peso !== undefined && !valido ? 'Peso no válido' : undefined} />
      <Segmentado
        opciones={[
          { id: 'hoy', texto: 'Cocinado hoy' },
          { id: 'ayer', texto: 'Ayer' },
        ]}
        valor={dia}
        alCambiar={setDia}
      />
      {p100 && (
        <p className="sub">
          {formatoNumero(p100.kcal)} kcal por 100 g{receta.raciones ? ` · ${receta.raciones} raciones de ${g(peso! / receta.raciones)}` : ''}
        </p>
      )}
      <button
        className="boton"
        disabled={!valido}
        onClick={async () => {
          await cocinarLote(receta.id, peso!, dia === 'hoy' ? hoy : sumarDias(hoy, -1))
          avisar(`Lote de ${receta.nombre}: ${g(peso!)}. Lo tienes en ＋ → Lotes`)
          alCerrar()
        }}
      >
        Guardar lote
      </button>
    </HojaInferior>
  )
}

// ── Lotes activos (pestaña Plan) ───────────────────────────────────────────

export function TarjetaLotes({ hoy }: { hoy: string }) {
  const { avisar } = useAvisos()
  const lotes = useConsulta(() => lotesActivos(hoy), [hoy])
  if (!lotes?.length) return null
  return (
    <section className="tarjeta">
      <h2>Lotes en la nevera</h2>
      {lotes.map((l) => (
        <div key={l.id} className="entrada">
          <div className="entrada-fila">
            <span className="entrada-nombre">🍱 {l.nombre}</span>
            <strong>
              quedan {g(l.restanteG)} de {g(l.pesoTotalG)}
            </strong>
          </div>
          <div className="entrada-fila">
            <span className="sub">{textoDias(l.fecha, hoy)}</span>
            <button
              className="enlace"
              onClick={async () => {
                await terminarLote(l.id)
                avisar(`Lote terminado: ${l.nombre}`, () => reabrirLote(l.id))
              }}
            >
              Terminar
            </button>
          </div>
        </div>
      ))}
      <p className="pie">Se registran desde ＋ (aparecen arriba). Un lote deja de mostrarse al acabarse o a los {DIAS_LOTE} días.</p>
    </section>
  )
}

// ── En Añadir: lotes activos y porción ─────────────────────────────────────

export function PanelLotes({ destino, nombreComida, hoy, alAnadido }: { destino: Destino; nombreComida: string; hoy: string; alAnadido: () => void }) {
  const lotes = useConsulta(() => lotesActivos(hoy), [hoy])
  const [elegido, setElegido] = useState<LoteConEstado | null>(null)
  if (!lotes?.length) return null
  return (
    <section className="panel-habitual">
      <div className="seccion-titulo">Lotes cocinados</div>
      {lotes.map((l) => (
        <button key={l.id} className="resultado" onClick={() => setElegido(l)}>
          <span className="resultado-nombre">🍱 {l.nombre}</span>
          <span className="resultado-datos">
            quedan {g(l.restanteG)} · {formatoNumero(l.nutrientes100.kcal)} kcal/100 g
          </span>
        </button>
      ))}
      <HojaPorcion lote={elegido} destino={destino} nombreComida={nombreComida} hoy={hoy} alCerrar={() => setElegido(null)} alAnadido={alAnadido} />
    </section>
  )
}

function HojaPorcion({ lote, destino, nombreComida, hoy, alCerrar, alAnadido }: { lote: LoteConEstado | null; destino: Destino; nombreComida: string; hoy: string; alCerrar: () => void; alAnadido: () => void }) {
  const { avisar } = useAvisos()
  const [gramos, setGramos] = useState<number | undefined>()
  const [clave, setClave] = useState(0)
  const [para, setPara] = useState<string>()
  const restante = useConsulta(() => restanteComida(destino.fecha, destino.comidaId), [destino.fecha, destino.comidaId, lote?.id])
  const sugerida = lote && restante ? gramosSugeridos(lote.nutrientes100, restante, lote.racionG) : undefined
  const tope = lote?.restanteG ?? 0
  const sug = sugerida ? Math.min(sugerida.gramos, Math.floor(tope)) : undefined
  // Al abrir un lote: propone lo que encaja, si no la ración, y nunca más de lo que queda.
  if (lote && para !== lote.id) {
    setPara(lote.id)
    setGramos(Math.round(Math.min(sug ?? lote.racionG ?? 200, tope)))
    setClave((k) => k + 1)
  }
  const usar = (v: number) => {
    setGramos(Math.round(v))
    setClave((k) => k + 1)
  }
  const valido = gramos !== undefined && gramos > 0 && gramos <= tope + 0.5
  const kcal = lote && valido ? (lote.nutrientes100.kcal * gramos!) / 100 : undefined
  return (
    <HojaInferior abierta={lote !== null} titulo={lote?.nombre} alCerrar={() => { setPara(undefined); alCerrar() }}>
      {lote && (
        <>
          <p className="sub">
            Quedan {g(lote.restanteG)} de {g(lote.pesoTotalG)} · {textoDias(lote.fecha, hoy)}
          </p>
          <div key={clave}>
            <CampoNumero etiqueta="Cantidad" unidad="g" valor={gramos} alCambiar={setGramos} error={gramos !== undefined && gramos > tope + 0.5 ? `Solo quedan ${g(tope)}` : undefined} />
          </div>
          <div className="referencias">
            {lote.racionG && lote.racionG <= tope + 0.5 && (
              <button className="chip" onClick={() => usar(lote.racionG!)}>
                1 ración ≈ {g(lote.racionG)}
              </button>
            )}
            {sug !== undefined && sug > 0 && (
              <button className="chip chip-acento" onClick={() => usar(sug)}>
                Encaja en {nombreComida}: {g(sug)}
              </button>
            )}
            <button className="chip" onClick={() => usar(Math.floor(tope))}>
              Todo lo que queda
            </button>
          </div>
          {kcal !== undefined && <p className="sub">{formatoNumero(kcal)} kcal</p>}
          <button
            className="boton"
            disabled={!valido}
            onClick={async () => {
              try {
                const e = await registrarDeLote(lote.id, gramos!, destino, hoy)
                avisar(`Añadido a ${nombreComida}: ${g(gramos!)} de ${lote.nombre} · ${formatoNumero(e.nutrientes.kcal)} kcal`, () => eliminarEntrada(e.id))
                setPara(undefined)
                alCerrar()
                alAnadido()
              } catch (err) {
                avisar((err as Error).message)
              }
            }}
          >
            Añadir a {nombreComida}
          </button>
        </>
      )}
    </HojaInferior>
  )
}
