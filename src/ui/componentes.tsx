/**
 * Sistema de diseño básico (fase 0): componentes reutilizables.
 * Principios (02_mapa_navegacion.md §3): hojas inferiores para editar, aviso con Deshacer
 * en toda acción destructiva, barra inferior con el botón central "＋".
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

// ── Tarjeta ────────────────────────────────────────────────────────────────
export function Tarjeta({ titulo, accion, children }: { titulo?: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="tarjeta">
      {(titulo || accion) && (
        <div className="tarjeta-cabecera">
          {titulo && <h2>{titulo}</h2>}
          {accion}
        </div>
      )}
      {children}
    </section>
  )
}

// ── Hoja inferior ──────────────────────────────────────────────────────────
export function HojaInferior({
  abierta,
  titulo,
  alCerrar,
  children,
}: {
  abierta: boolean
  titulo?: string
  alCerrar: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (!abierta) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar()
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [abierta, alCerrar])

  if (!abierta) return null
  return (
    <div className="hoja-fondo" onClick={alCerrar} role="presentation">
      <div className="hoja" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="hoja-asa" />
        {titulo && <h2 className="hoja-titulo">{titulo}</h2>}
        {children}
      </div>
    </div>
  )
}

// ── Avisos (toasts) con Deshacer ───────────────────────────────────────────
interface Aviso {
  id: number
  texto: string
  deshacer?: () => void
}
interface ContextoAvisos {
  avisar: (texto: string, deshacer?: () => void) => void
}
const AvisosCtx = createContext<ContextoAvisos>({ avisar: () => {} })

export function useAvisos() {
  return useContext(AvisosCtx)
}

const DURACION_AVISO_MS = 5000

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const contador = useRef(0)
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined)

  const avisar = useCallback((texto: string, deshacer?: () => void) => {
    clearTimeout(temporizador.current)
    const id = ++contador.current
    setAviso({ id, texto, deshacer })
    temporizador.current = setTimeout(() => setAviso((a) => (a?.id === id ? null : a)), DURACION_AVISO_MS)
  }, [])

  useEffect(() => () => clearTimeout(temporizador.current), [])

  return (
    <AvisosCtx.Provider value={{ avisar }}>
      {children}
      {aviso && (
        <div className="aviso-flotante" role="status" key={aviso.id}>
          <span>{aviso.texto}</span>
          {aviso.deshacer && (
            <button
              className="enlace"
              onClick={() => {
                aviso.deshacer?.()
                setAviso(null)
              }}
            >
              Deshacer
            </button>
          )}
        </div>
      )}
    </AvisosCtx.Provider>
  )
}

// ── Barra inferior ─────────────────────────────────────────────────────────
export type Seccion = 'hoy' | 'plan' | 'entreno' | 'progreso'

const SECCIONES: { id: Seccion; etiqueta: string; icono: string }[] = [
  { id: 'hoy', etiqueta: 'Hoy', icono: '◉' },
  { id: 'plan', etiqueta: 'Plan', icono: '▦' },
  { id: 'entreno', etiqueta: 'Entreno', icono: '⚡' },
  { id: 'progreso', etiqueta: 'Progreso', icono: '↗' },
]

export function BarraInferior({
  activa,
  alCambiar,
  alAnadir,
}: {
  activa: Seccion
  alCambiar: (s: Seccion) => void
  alAnadir: () => void
}) {
  const boton = (s: (typeof SECCIONES)[number]) => (
    <button
      key={s.id}
      className={`barra-boton ${activa === s.id ? 'activa' : ''}`}
      onClick={() => alCambiar(s.id)}
      aria-current={activa === s.id ? 'page' : undefined}
    >
      <span className="barra-icono">{s.icono}</span>
      {s.etiqueta}
    </button>
  )
  return (
    <nav className="barra-inferior" aria-label="Navegación principal">
      {SECCIONES.slice(0, 2).map(boton)}
      <button className="barra-anadir" onClick={alAnadir} aria-label="Añadir">
        ＋
      </button>
      {SECCIONES.slice(2).map(boton)}
    </nav>
  )
}
