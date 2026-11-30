/** Fila de un alimento del diario: deslizar a la izquierda para eliminar (con Deshacer) y tocar para editar. */
import { useRef, useState } from 'react'
import { macrosEntrada, type EntradaResumen } from '../core/dia'
import { formatoNumero, redondearGramos } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import { actualizarEntrada, eliminarEntrada, restaurarEntrada } from '../db/diario'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { aNumero, Segmentado } from '../ui/formulario'

const UMBRAL = 60
const ANCHO_BOTON = 96

export function useEliminarConDeshacer() {
  const { avisar } = useAvisos()
  return async (e: EntradaResumen) => {
    await eliminarEntrada(e.id)
    avisar(`Eliminado: ${e.nombre}`, () => restaurarEntrada(e.id))
  }
}

export function FilaEntrada({ e, alTocar }: { e: EntradaResumen; alTocar: () => void }) {
  const eliminar = useEliminarConDeshacer()
  const [dx, setDx] = useState(0)
  const [abierta, setAbierta] = useState(false)
  const [arrastrando, setArrastrando] = useState(false)
  const inicio = useRef<{ x: number; y: number; movido: boolean } | null>(null)
  const m = macrosEntrada(e.nutrientes)

  const fin = () => {
    if (!inicio.current) return
    const movido = inicio.current.movido
    inicio.current = null
    setArrastrando(false)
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
    <div className={`entrada-contenedor ${e.estado === 'planificada' ? 'planificada' : ''}`}>
      <button className="entrada-eliminar" onClick={() => eliminar(e)} aria-label={`Eliminar ${e.nombre}`} tabIndex={abierta ? 0 : -1}>
        Eliminar
      </button>
      <div
        className="entrada"
        style={{ transform: `translateX(${dx}px)`, transition: arrastrando ? 'none' : 'transform 0.2s ease' }}
        role="button"
        tabIndex={0}
        aria-label={`${e.nombre}, ${Math.round(e.cantidad)} ${e.unidad}. Tocar para editar`}
        onKeyDown={(k) => {
          if (k.key === 'Enter') alTocar()
          if (k.key === 'Delete') eliminar(e)
        }}
        onPointerDown={(p) => {
          inicio.current = { x: p.clientX - (abierta ? -ANCHO_BOTON : 0), y: p.clientY, movido: false }
          setArrastrando(true)
        }}
        onPointerMove={(p) => {
          if (!inicio.current) return
          const d = p.clientX - inicio.current.x
          const dy = p.clientY - inicio.current.y
          if (Math.abs(d) > 8 || Math.abs(dy) > 8) inicio.current.movido = true
          if (Math.abs(dy) > Math.abs(d)) return // desplazamiento vertical de la página
          setDx(Math.max(-ANCHO_BOTON * 1.3, Math.min(0, d)))
        }}
        onPointerUp={fin}
        onPointerCancel={() => {
          inicio.current = null
          setArrastrando(false)
          setDx(abierta ? -ANCHO_BOTON : 0)
        }}
      >
        <div className="entrada-fila">
          <span className="entrada-nombre">{e.nombre}</span>
          <span>
            {formatoNumero(redondearGramos(e.cantidad), e.cantidad < 10 ? 1 : 0)} {e.unidad}
          </span>
        </div>
        <div className="sub">
          {formatoNumero(m.kcal)} kcal · P {formatoNumero(m.proteina, 1)} g · C {formatoNumero(m.carbohidratos, 1)} g · G {formatoNumero(m.grasa, 1)} g
        </div>
      </div>
    </div>
  )
}

/** Hoja para editar una entrada (P-09): gramos, comida y eliminar. */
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
  const cantidad = aNumero(texto)
  const valida = cantidad !== undefined && cantidad > 0 && cantidad <= 5000

  return (
    <HojaInferior
      abierta={e !== null}
      titulo={e?.nombre}
      alCerrar={() => {
        setAbiertaPara(undefined)
        alCerrar()
      }}
    >
      {e && (
        <>
          <span className="campo-con-unidad">
            <input className="campo cantidad" inputMode="decimal" value={texto} onChange={(x) => setTexto(x.target.value)} aria-label="Cantidad" />
            <span className="unidad">{e.unidad}</span>
          </span>
          {valida && <p className="sub">{formatoNumero((macrosEntrada(e.nutrientes).kcal * cantidad!) / e.cantidad)} kcal</p>}
          <div className="campo-grupo">
            <span className="campo-etiqueta">Comida</span>
            <Segmentado opciones={reparto.map((c) => ({ id: c.id, texto: c.nombre }))} valor={comidaId} alCambiar={setComidaId} />
          </div>
          <button
            className="boton"
            disabled={!valida}
            onClick={async () => {
              await actualizarEntrada(e.id, { cantidad: cantidad!, comidaId })
              avisar('Cambios guardados')
              setAbiertaPara(undefined)
              alCerrar()
            }}
          >
            Guardar
          </button>
          <button
            className="boton boton-peligro"
            onClick={async () => {
              await eliminar(e)
              setAbiertaPara(undefined)
              alCerrar()
            }}
          >
            Eliminar
          </button>
        </>
      )}
    </HojaInferior>
  )
}
