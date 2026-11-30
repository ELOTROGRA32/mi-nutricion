/** Panel «lo habitual» de Añadir (entrega 7, P-12): comidas habituales, favoritos y recientes. */
import { useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { formatoNumero, redondearGramos } from '../core/nutricion'
import type { Alimento } from '../db/db'
import { eliminarEntrada, eliminarEntradas, useConsulta, type Destino } from '../db/diario'
import {
  anadirHabitual,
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

const textoCantidad = (s: Sugerencia) => `${formatoNumero(redondearGramos(s.cantidad), s.cantidad < 10 ? 1 : 0)} ${s.unidad}`

export default function PanelHabitual({
  destino,
  nombreComida,
  alAbrir,
  alAnadido,
}: {
  destino: Destino
  nombreComida: string
  alAbrir: (a: Alimento) => void
  alAnadido: () => void
}) {
  const { avisar } = useAvisos()
  const [editar, setEditar] = useState(false)
  const habituales = useConsulta(() => listarHabituales(), [])
  const favoritos = useConsulta(() => listarFavoritos(), [])
  const ultimos = useConsulta(() => recientes(destino.comidaId), [destino.comidaId])
  if (!habituales || !favoritos || !ultimos) return null

  const idsFav = new Set(favoritos.map((f) => f.alimento.id))
  const rec = ultimos.filter((r) => !idsFav.has(r.alimento.id))
  const habs = [...habituales].sort((a, b) => Number(b.comidaSugerida === destino.comidaId) - Number(a.comidaSugerida === destino.comidaId))
  const vacio = habs.length === 0 && favoritos.length === 0 && rec.length === 0

  if (vacio) {
    return (
      <p className="pie">
        Aquí aparecerán lo último que añadas, tus favoritos (♡ en la ficha de un alimento) y tus comidas habituales (⋯ de una comida → «Guardar como comida habitual»).
      </p>
    )
  }

  const anadir = async (s: Sugerencia, origen: 'favorito' | 'reciente') => {
    const e = await anadirSugerencia(s, destino, origen)
    const m = macrosEntrada(calcularCantidad(s.alimento, s.cantidad, s.unidad).nutrientes)
    avisar(`Añadido a ${nombreComida} · ${s.alimento.nombre} · ${formatoNumero(m.kcal)} kcal`, () => eliminarEntrada(e.id))
    alAnadido()
  }

  const fila = (s: Sugerencia, origen: 'favorito' | 'reciente') => (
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
      {(habs.length > 0 || favoritos.length > 0) && (
        <div className="panel-habitual-editar">
          <button className="enlace" onClick={() => setEditar((v) => !v)}>
            {editar ? 'Hecho' : 'Editar'}
          </button>
        </div>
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
                    avisar(`Añadido a ${nombreComida} · ${c.nombre} · ${formatoNumero(kcalHabitual(c))} kcal`, () => eliminarEntradas(ids))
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
