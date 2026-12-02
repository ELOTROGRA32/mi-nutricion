/** Panel «lo habitual» de Añadir (entrega 7, P-12): comidas habituales, favoritos y recientes. */
import { useState } from 'react'
import { deISO } from '../core/fechas'
import { macrosEntrada } from '../core/dia'
import { formatoNumero, redondearGramos } from '../core/nutricion'
import type { Alimento } from '../db/db'
import { eliminarEntrada, eliminarEntradas, useConsulta, type Destino } from '../db/diario'
import {
  aceptarPropuesta,
  anadirHabitual,
  deshacerRechazo,
  nombrePropuesta,
  propuestaHabitual,
  rechazarPropuesta,
  sugeridos,
  type PropuestaHabitual,
  anadirSugerencia,
  eliminarHabitual,
  kcalHabitual,
  listarFavoritos,
  listarHabituales,
  quitarFavorito,
  recientes,
  restaurarFavorito,
  restaurarHabitual,
  type Sugerencia,
} from '../db/habitual'
import { calcularCantidad } from '../db/diario'
import { useAvisos } from '../ui/componentes'

const DIA_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const textoCantidad = (s: Sugerencia) => `${formatoNumero(redondearGramos(s.cantidad), s.cantidad < 10 ? 1 : 0)} ${s.unidad}`

export default function PanelHabitual({
  destino,
  nombreComida,
  hoy,
  alAbrir,
  alAnadido,
}: {
  destino: Destino
  nombreComida: string
  hoy: string
  alAbrir: (a: Alimento) => void
  alAnadido: () => void
}) {
  const { avisar } = useAvisos()
  const [editar, setEditar] = useState(false)
  const habituales = useConsulta(() => listarHabituales(), [])
  const favoritos = useConsulta(() => listarFavoritos(), [])
  const ultimos = useConsulta(() => recientes(destino.comidaId), [destino.comidaId])
  const sugerencias = useConsulta(() => sugeridos(destino), [destino.comidaId, destino.fecha])
  const propuesta = useConsulta(() => propuestaHabitual(destino.comidaId, hoy), [destino.comidaId, hoy])
  if (!habituales || !favoritos || !ultimos || !sugerencias) return null

  const idsFav = new Set(favoritos.map((f) => f.alimento.id))
  const sug = sugerencias.filter((r) => !idsFav.has(r.alimento.id))
  const idsSug = new Set(sug.map((r) => r.alimento.id))
  const rec = ultimos.filter((r) => !idsFav.has(r.alimento.id) && !idsSug.has(r.alimento.id))
  const habs = [...habituales].sort((a, b) => Number(b.comidaSugerida === destino.comidaId) - Number(a.comidaSugerida === destino.comidaId))
  const vacio = habs.length === 0 && favoritos.length === 0 && rec.length === 0 && sug.length === 0 && !propuesta

  if (vacio) {
    return (
      <p className="pie">
        Aquí aparecerán lo último que añadas, tus favoritos (♡ en la ficha de un alimento) y tus comidas habituales (⋯ de una comida → «Guardar como comida habitual»).
      </p>
    )
  }

  const anadir = async (s: Sugerencia, origen: 'favorito' | 'reciente' | 'sugerido') => {
    const e = await anadirSugerencia(s, destino, origen)
    const m = macrosEntrada(calcularCantidad(s.alimento, s.cantidad, s.unidad).nutrientes)
    avisar(`${destino.plan ? 'Planificado en' : 'Añadido a'} ${nombreComida} · ${s.alimento.nombre} · ${formatoNumero(m.kcal)} kcal`, () => eliminarEntrada(e.id))
    alAnadido()
  }

  const fila = (s: Sugerencia, origen: 'favorito' | 'reciente' | 'sugerido') => (
    <div key={`${origen}-${s.alimento.id}`} className="fila-habitual">
      <button className="fila-habitual-nombre" onClick={() => alAbrir(s.alimento)}>
        {s.alimento.nombre}
        <span className="sub"> · {formatoNumero(macrosEntrada(calcularCantidad(s.alimento, s.cantidad, s.unidad).nutrientes).kcal)} kcal</span>
      </button>
      {editar && s.favoritoId ? (
        <button
          className="chip peligro"
          onClick={async () => {
            const id = s.favoritoId!
            await quitarFavorito(id)
            avisar(`Quitado de favoritos: ${s.alimento.nombre}`, () => restaurarFavorito(id))
          }}
        >
          Quitar
        </button>
      ) : (
        <button className="chip anadir-rapido" onClick={() => anadir(s, origen)} aria-label={`Añadir ${s.alimento.nombre}, ${textoCantidad(s)}`}>
          ＋ {textoCantidad(s)}
        </button>
      )}
    </div>
  )

  return (
    <div className="panel-habitual">
      {propuesta && !destino.plan && <TarjetaPropuesta key={propuesta.clave} p={propuesta} nombreComida={nombreComida} hoy={hoy} />}
      {(habs.length > 0 || favoritos.length > 0) && (
        <div className="panel-habitual-editar">
          <button className="enlace" onClick={() => setEditar((v) => !v)}>
            {editar ? 'Hecho' : 'Editar'}
          </button>
        </div>
      )}
      {sug.length > 0 && (
        <section>
          <h3 className="seccion-titulo">Sueles tomar los {DIA_SEMANA[deISO(destino.fecha).getDay()]}</h3>
          {sug.map((r) => fila(r, 'sugerido'))}
        </section>
      )}
      {habs.length > 0 && (
        <section>
          <h3 className="seccion-titulo">Comidas habituales</h3>
          {habs.map((c) => (
            <div key={c.id} className="fila-habitual">
              <div className="fila-habitual-nombre">
                {c.nombre}
                <span className="sub">
                  {' '}
                  · {c.items.length} alimento{c.items.length === 1 ? '' : 's'} · {formatoNumero(kcalHabitual(c))} kcal
                </span>
              </div>
              {editar ? (
                <button
                  className="chip peligro"
                  onClick={async () => {
                    await eliminarHabitual(c.id)
                    avisar(`Comida habitual eliminada: ${c.nombre}`, () => restaurarHabitual(c.id))
                  }}
                >
                  Quitar
                </button>
              ) : (
                <button
                  className="chip anadir-rapido"
                  aria-label={`Añadir ${c.nombre}`}
                  onClick={async () => {
                    const ids = await anadirHabitual(c.id, destino)
                    avisar(`${destino.plan ? 'Planificado en' : 'Añadido a'} ${nombreComida} · ${c.nombre} · ${formatoNumero(kcalHabitual(c))} kcal`, () => eliminarEntradas(ids))
                    alAnadido()
                  }}
                >
                  ＋ Añadir
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      {favoritos.length > 0 && (
        <section>
          <h3 className="seccion-titulo">Favoritos</h3>
          {favoritos.map((f) => fila(f, 'favorito'))}
        </section>
      )}
      {rec.length > 0 && (
        <section>
          <h3 className="seccion-titulo">Recientes</h3>
          {rec.map((r) => fila(r, 'reciente'))}
        </section>
      )}
    </div>
  )
}

/** Propuesta de guardar como habitual una comida que se repite (REC-04, RN-45). */
function TarjetaPropuesta({ p, nombreComida, hoy }: { p: PropuestaHabitual; nombreComida: string; hoy: string }) {
  const { avisar } = useAvisos()
  const [nombre, setNombre] = useState(() => nombrePropuesta(p))
  return (
    <section className="propuesta-habitual" aria-label="Propuesta de comida habitual">
      <p>
        Has tomado <strong>{p.nombres.join(', ')}</strong> juntos en {nombreComida.toLowerCase()} {p.veces} veces en el último mes. ¿Lo guardas como comida habitual para añadirlo con un toque?
      </p>
      <input className="campo" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre de la comida habitual" />
      <div className="botones-fila">
        <button
          className="boton"
          onClick={async () => {
            const c = await aceptarPropuesta(p, nombre)
            avisar(`Guardada: ${c.nombre}`, () => eliminarHabitual(c.id))
          }}
        >
          Guardar
        </button>
        <button
          className="boton boton-secundario"
          onClick={async () => {
            await rechazarPropuesta(p, hoy)
            avisar('No te lo vuelvo a proponer en 30 días', () => deshacerRechazo(p))
          }}
        >
          No, gracias
        </button>
      </div>
    </section>
  )
}
