/** Controles de formulario reutilizables (fase 1). */
import { useState, type ReactNode } from 'react'

/** Convierte texto con coma o punto en número (undefined si vacío o inválido). */
export function aNumero(texto: string): number | undefined {
  const t = texto.trim().replace(',', '.')
  if (t === '') return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined
}

/**
 * Campo con etiqueta. Para un único control (input) usa <label>; para grupos de botones (grupo)
 * usa role="group", porque un <label> que envuelve botones activaría siempre el primero.
 */
export function Campo({
  etiqueta,
  error,
  ayuda,
  grupo,
  children,
}: {
  etiqueta: string
  error?: string
  ayuda?: string
  grupo?: boolean
  children: ReactNode
}) {
  const contenido = (
    <>
      <span className="campo-etiqueta">{etiqueta}</span>
      {children}
      {ayuda && !error && <span className="campo-ayuda">{ayuda}</span>}
      {error && <span className="campo-error">{error}</span>}
    </>
  )
  return grupo ? (
    <div className="campo-grupo" role="group" aria-label={etiqueta}>
      {contenido}
    </div>
  ) : (
    <label className="campo-grupo">{contenido}</label>
  )
}

/** Campo numérico con teclado decimal y sufijo de unidad. */
export function CampoNumero({
  etiqueta,
  valor,
  alCambiar,
  unidad,
  error,
  ayuda,
  placeholder,
}: {
  etiqueta: string
  valor: number | undefined
  alCambiar: (v: number | undefined) => void
  unidad?: string
  error?: string
  ayuda?: string
  placeholder?: string
}) {
  const [texto, setTexto] = useState(valor === undefined ? '' : String(valor).replace('.', ','))
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda}>
      <span className="campo-con-unidad">
        <input
          className="campo"
          inputMode="decimal"
          placeholder={placeholder}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            alCambiar(aNumero(e.target.value))
          }}
        />
        {unidad && <span className="unidad">{unidad}</span>}
      </span>
    </Campo>
  )
}

/** Selector de opciones en forma de botones segmentados. */
export function Segmentado<T extends string>({
  opciones,
  valor,
  alCambiar,
}: {
  opciones: { id: T; texto: string }[]
  valor: T | undefined
  alCambiar: (v: T) => void
}) {
  return (
    <div className="segmentado" role="radiogroup">
      {opciones.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={valor === o.id}
          className={valor === o.id ? 'activa' : ''}
          onClick={() => alCambiar(o.id)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  )
}

/** Lista de opciones grandes con título y descripción (tarjetas seleccionables). */
export function OpcionesTarjeta<T extends string>({
  opciones,
  valor,
  alCambiar,
}: {
  opciones: { id: T; titulo: string; descripcion?: string; extra?: string }[]
  valor: T | undefined
  alCambiar: (v: T) => void
}) {
  return (
    <div className="opciones" role="radiogroup">
      {opciones.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={valor === o.id}
          className={`opcion ${valor === o.id ? 'activa' : ''}`}
          onClick={() => alCambiar(o.id)}
        >
          <span className="opcion-titulo">
            {o.titulo}
            {o.extra && <span className="sub"> · {o.extra}</span>}
          </span>
          {o.descripcion && <span className="opcion-desc">{o.descripcion}</span>}
        </button>
      ))}
    </div>
  )
}

export function Casilla({ marcada, alCambiar, children }: { marcada: boolean; alCambiar: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="casilla">
      <input type="checkbox" checked={marcada} onChange={(e) => alCambiar(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}
