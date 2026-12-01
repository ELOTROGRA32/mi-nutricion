/**
 * Fila de un alimento del diario:
 * - deslizar a la izquierda → Eliminar (con Deshacer);
 * - tocar → editar;
 * - mantener pulsado → selección múltiple (entrega 5).
 */
import { useEffect, useRef, useState } from 'react'
import { macrosEntrada, type EntradaResumen } from '../core/dia'
import { formatoNumero, redondearGramos } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import { actualizarEntrada, duplicarEntrada, eliminarEntrada, eliminarEntradas, restaurarEntrada } from '../db/diario'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { desglosarEntrada, deshacerDesglose } from '../db/recetas'
import { aNumero, Segmentado } from '../ui/formulario'

const UMBRAL = 60
const ANCHO_BOTON = 96
const PULSACION_LARGA_MS = 500

export function useEliminarConDeshacer() {
  const { avisar } = useAvisos()
  return async (e: EntradaResumen) => {
    await eliminarEntrada(e.id)
    avisar(`Eliminado: ${e.nombre}`, () => restaurarEntrada(e.id))
  }
}

function textoCantidad(e: EntradaResumen): string {
  if (e.tipo === 'manual') return 'registro rápido'
  return `${formatoNumero(redondearGramos(e.cantidad), e.cantidad < 10 ? 1 : 0)} ${e.unidad}`
}

export function FilaEntrada({
  e,
  alTocar,
  alMantener,
  seleccionando = false,
  seleccionada = false,
}: {
  e: EntradaResumen
  alTocar: () => void
  alMantener?: () => void
  seleccionando?: boolean
  seleccionada?: boolean
}) {
  const eliminar = useEliminarConDeshacer()
  const [dx, setDx] = useState(0)
  const [abierta, setAbierta] = useState(false)
  const [arrastrando, setArrastrando] = useState(false)
  const inicio = useRef<{ x: number; y: number; movido: boolean; largo: boolean } | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined)
  const m = macrosEntrada(e.nutrientes)

  useEffect(() => () => clearTimeout(temporizador.current), [])
  useEffect(() => {
    if (seleccionando) {
      setAbierta(false)
      setDx(0)
    }
  }, [seleccionando])

  const fin = () => {
    clearTimeout(temporizador.current)
    if (!inicio.current) return
    const { movido, largo } = inicio.current
    inicio.current = null
    setArrastrando(false)
    if (largo) return // la pulsación larga ya hizo su acción
    if (seleccionando) {
      if (!movido) alTocar()
      return
    }
    if (dx < -UMBRAL) {
      setAbierta(true)
      setDx(-ANCHO_BOTON)
    } else {
      setAbierta(false)
      setDx(0)
      if (!movido && !abierta) alTocar()
    }
  }

  return (
    <div className={`entrada-contenedor ${e.estado === 'planificada' ? 'planificada' : ''} ${seleccionada ? 'seleccionada' : ''}`}>
      {!seleccionando && (
        <button className="entrada-eliminar" onClick={() => eliminar(e)} aria-label={`Eliminar ${e.nombre}`} tabIndex={abierta ? 0 : -1}>
          Eliminar
        </button>
      )}
      <div
        className="entrada"
        style={{ transform: `translateX(${dx}px)`, transition: arrastrando ? 'none' : 'transform 0.2s ease' }}
        role={seleccionando ? 'checkbox' : 'button'}
        aria-checked={seleccionando ? seleccionada : undefined}
        tabIndex={0}
        aria-label={`${e.nombre}, ${textoCantidad(e)}${seleccionando ? '' : '. Tocar para editar'}`}
        onKeyDown={(k) => {
          if (k.key === 'Enter' || k.key === ' ') alTocar()
          if (k.key === 'Delete' && !seleccionando) eliminar(e)
        }}
        onContextMenu={(ev) => ev.preventDefault()}
        onPointerDown={(p) => {
          inicio.current = { x: p.clientX - (abierta ? -ANCHO_BOTON : 0), y: p.clientY, movido: false, largo: false }
          setArrastrando(true)
          if (alMantener && !seleccionando) {
            temporizador.current = setTimeout(() => {
              if (inicio.current && !inicio.current.movido) {
                inicio.current.largo = true
                navigator.vibrate?.(15)
                alMantener()
              }
            }, PULSACION_LARGA_MS)
          }
        }}
        onPointerMove={(p) => {
          if (!inicio.current) return
          const d = p.clientX - inicio.current.x
          const dy = p.clientY - inicio.current.y
          if (Math.abs(d) > 8 || Math.abs(dy) > 8) {
            inicio.current.movido = true
            clearTimeout(temporizador.current)
          }
          if (seleccionando || Math.abs(dy) > Math.abs(d)) return
          setDx(Math.max(-ANCHO_BOTON * 1.3, Math.min(0, d)))
        }}
        onPointerUp={fin}
        onPointerCancel={() => {
          clearTimeout(temporizador.current)
          inicio.current = null
          setArrastrando(false)
          setDx(abierta ? -ANCHO_BOTON : 0)
        }}
      >
        <div className="entrada-fila">
          {seleccionando && <span className={`marca ${seleccionada ? 'si' : ''}`} aria-hidden="true">{seleccionada ? '✓' : ''}</span>}
          <span className="entrada-nombre">{e.nombre}</span>
          <span className={e.tipo === 'manual' ? 'sub' : ''}>{textoCantidad(e)}</span>
        </div>
        <div className="sub">
          {formatoNumero(m.kcal)} kcal · P {formatoNumero(m.proteina, 1)} g · C {formatoNumero(m.carbohidratos, 1)} g · G {formatoNumero(m.grasa, 1)} g
        </div>
      </div>
    </div>
  )
}

/** Hoja para editar una entrada (P-09): gramos, comida, duplicar y eliminar. */
export function HojaEditarEntrada({ e, reparto, alCerrar }: { e: EntradaResumen | null; reparto: ComidaReparto[]; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const eliminar = useEliminarConDeshacer()
  const [texto, setTexto] = useState('')
  const [comidaId, setComidaId] = useState('')
  const [abiertaPara, setAbiertaPara] = useState<string>()
  if (e && abiertaPara !== e.id) {
    setAbiertaPara(e.id)
    setTexto(String(redondearGramos(e.cantidad)).replace('.', ','))
    setComidaId(e.comidaId)
  }
  const manual = e?.tipo === 'manual'
  const cantidad = manual ? e?.cantidad : aNumero(texto)
  const valida = cantidad !== undefined && cantidad > 0 && cantidad <= 5000
  const cerrar = () => {
    setAbiertaPara(undefined)
    alCerrar()
  }

  return (
    <HojaInferior abierta={e !== null} titulo={e?.nombre} alCerrar={cerrar}>
      {e && (
        <>
          {manual ? (
            <p className="sub">Registro rápido · {formatoNumero(macrosEntrada(e.nutrientes).kcal)} kcal</p>
          ) : (
            <>
              <span className="campo-con-unidad">
                <input className="campo cantidad" inputMode="decimal" value={texto} onChange={(x) => setTexto(x.target.value)} aria-label="Cantidad" />
                <span className="unidad">{e.unidad}</span>
              </span>
              {valida && <p className="sub">{formatoNumero((macrosEntrada(e.nutrientes).kcal * cantidad!) / e.cantidad)} kcal</p>}
            </>
          )}
          <div className="campo-grupo">
            <span className="campo-etiqueta">Comida</span>
            <Segmentado opciones={reparto.map((c) => ({ id: c.id, texto: c.nombre }))} valor={comidaId} alCambiar={setComidaId} />
          </div>
          <button
            className="boton"
            disabled={!valida}
            onClick={async () => {
              await actualizarEntrada(e.id, manual ? { comidaId } : { cantidad: cantidad!, comidaId })
              avisar('Cambios guardados')
              cerrar()
            }}
          >
            Guardar
          </button>
          {e.alimentoId?.startsWith('receta-') && (
            <button
              className="boton boton-secundario"
              onClick={async () => {
                try {
                  const nuevas = await desglosarEntrada(e.id)
                  avisar(`Desglosado en ${nuevas.length} ingredientes`, () => deshacerDesglose(e.id, nuevas))
                  cerrar()
                } catch (err) {
                  avisar((err as Error).message)
                }
              }}
            >
              Desglosar en ingredientes
            </button>
          )}
          <button
            className="boton boton-secundario"
            onClick={async () => {
              const nueva = await duplicarEntrada(e.id)
              avisar(`Duplicado: ${e.nombre}`, nueva ? () => eliminarEntradas([nueva]) : undefined)
              cerrar()
            }}
          >
            Duplicar
          </button>
          <button
            className="boton boton-peligro"
            onClick={async () => {
              await eliminar(e)
              cerrar()
            }}
          >
            Eliminar
          </button>
        </>
      )}
    </HojaInferior>
  )
}
