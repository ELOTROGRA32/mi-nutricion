/**
 * Lista de la compra (P-18; PLA-05, IMP-03; fase 3 entrega 4). Se calcula a partir de lo planificado en
 * el rango elegido, así que se actualiza sola al cambiar el plan; las marcas y lo añadido a mano se conservan.
 */
import { useMemo, useState } from 'react'
import { exportarListaMd, filasCompra, porSeccion, SECCIONES, textoCompartir, type EstadoCompra, type FilaCompra } from '../core/compra'
import { deISO, lunesDe, sumarDias } from '../core/fechas'
import { anadirSuelto, datosLista, desmarcarTodo, guardarRangoLista, marcarElemento, quitarSuelto, quitarSueltosComprados, restaurarEstadoLista } from '../db/compra'
import { useConsulta } from '../db/diario'
import { compartirArchivo, compartirTexto } from '../dispositivo/compartir'
import { useAvisos } from '../ui/componentes'

const corta = (iso: string) => {
  const d = deISO(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

export default function Compra({ hoy, alCerrar, alImportar }: { hoy: string; alCerrar: () => void; alImportar: () => void }) {
  const { avisar } = useAvisos()
  const datos = useConsulta(() => datosLista(hoy), [hoy])
  const [nombre, setNombre] = useState('')
  const [cantidad, setCantidad] = useState('')
  const [seccion, setSeccion] = useState('')
  const filas = useMemo(() => (datos ? filasCompra(datos.elementos, datos.estado.marcas, datos.estado.sueltos) : []), [datos])
  if (!datos) return null
  const { desde, hasta } = datos
  const titulo = `Compra del ${corta(desde)} al ${corta(hasta)}`
  const pendientes = filas.filter((f) => !f.estado).length
  const cantidadDe = (clave: string) => datos.elementos.find((e) => e.clave === clave)?.cantidad

  const marcar = async (f: FilaCompra, estado: EstadoCompra | null) => {
    const antes = await marcarElemento(f.clave, estado, cantidadDe(f.clave))
    if (estado === 'tengo') avisar(`${f.nombre}: ya lo tienes`, () => restaurarEstadoLista(antes))
  }
  const rango = (d: string, h: string) => guardarRangoLista(d, h)
  const semana = lunesDe(hoy)

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCerrar}>
          ‹ Volver
        </button>
        <span className="sub">Lista de la compra</span>
      </header>
      <h2>{titulo}</h2>
      <div className="atajos-fecha" role="group" aria-label="Fechas de la compra">
        {(
          [
            ['7 días desde hoy', hoy, sumarDias(hoy, 6)],
            ['Esta semana', semana, sumarDias(semana, 6)],
            ['La semana que viene', sumarDias(semana, 7), sumarDias(semana, 13)],
          ] as const
        ).map(([t, d, h]) => (
          <button key={t} className={`chip ${desde === d && hasta === h ? 'activo' : ''}`} aria-pressed={desde === d && hasta === h} onClick={() => rango(d, h)}>
            {t}
          </button>
        ))}
      </div>
      <div className="fila-fechas">
        <label className="campo-grupo">
          <span className="campo-etiqueta">Desde</span>
          <input type="date" value={desde} onChange={(e) => e.target.value && rango(e.target.value, hasta < e.target.value ? e.target.value : hasta)} />
        </label>
        <label className="campo-grupo">
          <span className="campo-etiqueta">Hasta</span>
          <input type="date" value={hasta} min={desde} onChange={(e) => e.target.value && rango(desde, e.target.value)} />
        </label>
      </div>

      {filas.length === 0 ? (
        <p className="sub">No hay nada planificado en esas fechas. Planifica en la pestaña Plan (o importa el menú de tu chat) y la lista se hará sola. También puedes añadir cosas sueltas aquí abajo.</p>
      ) : (
        <p className="sub">
          {pendientes ? `${pendientes} por comprar` : 'Todo comprado ✓'} · {filas.length - pendientes} hecho{filas.length - pendientes === 1 ? '' : 's'}. Se actualiza sola si cambias el plan; lo marcado se conserva.
        </p>
      )}

      {porSeccion(filas).map((s) => (
        <section key={s.seccion} className="tarjeta" aria-label={`Sección ${s.seccion}`}>
          <h2>{s.seccion}</h2>
          <ul className="lista-compra">
            {s.filas.map((f) => (
              <li key={f.clave} className={f.estado ? 'hecho' : ''}>
                <label className="casilla">
                  <input type="checkbox" checked={f.estado === 'comprado'} onChange={(e) => marcar(f, e.target.checked ? 'comprado' : null)} aria-label={`Comprado: ${f.nombre}`} />
                  <span>
                    {f.nombre}
                    {f.cantidad && <span className="sub"> · {f.cantidad}</span>}
                    {f.falta && <span className="aviso-texto"> · faltan {f.falta} (el plan ha cambiado)</span>}
                    {f.estado === 'tengo' && <span className="sub"> · ya lo tienes</span>}
                  </span>
                </label>
                <button className="enlace" aria-label={f.estado === 'tengo' ? `No lo tengo: ${f.nombre}` : `Ya lo tengo: ${f.nombre}`} onClick={() => marcar(f, f.estado === 'tengo' ? null : 'tengo')}>
                  {f.estado === 'tengo' ? 'No lo tengo' : 'Ya lo tengo'}
                </button>
                {f.suelto && (
                  <button
                    className="enlace"
                    aria-label={`Quitar ${f.nombre}`}
                    onClick={async () => {
                      const antes = await quitarSuelto(f.clave)
                      avisar(`${f.nombre} quitado`, () => restaurarEstadoLista(antes))
                    }}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="tarjeta">
        <h2>Añadir algo suelto</h2>
        <form
          className="anadir-suelto"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!nombre.trim()) return
            const s = await anadirSuelto({ nombre, cantidad, seccion })
            setNombre('')
            setCantidad('')
            avisar(`${s.nombre} añadido a ${s.seccion}`)
          }}
        >
          <input type="text" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Papel de cocina, tomates…" aria-label="Qué añadir" />
          <input type="text" className="campo-corto" value={cantidad} onChange={(e) => setCantidad(e.target.value)} placeholder="2 rollos" aria-label="Cantidad (opcional)" />
          <select value={seccion} onChange={(e) => setSeccion(e.target.value)} aria-label="Sección">
            <option value="">Sección automática</option>
            {SECCIONES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button className="boton boton-secundario" type="submit" disabled={!nombre.trim()}>
            Añadir
          </button>
        </form>
      </section>

      <section className="tarjeta">
        <button
          className="boton"
          disabled={!pendientes}
          onClick={async () => {
            const r = await compartirTexto(textoCompartir(filas, titulo), titulo)
            if (r === 'copiado') avisar('Lista copiada: pégala donde quieras')
            else if (r === 'error') avisar('No se ha podido compartir')
          }}
        >
          📤 Compartir lo que falta
        </button>
        <button className="boton boton-secundario" disabled={!filas.length} onClick={() => compartirArchivo(exportarListaMd(filas, titulo), `compra-${desde}.md`, 'text/plain')}>
          Exportar a .md
        </button>
        <button className="boton boton-secundario" onClick={alImportar}>
          📥 Importar una lista .md
        </button>
        {filas.some((f) => f.estado) && (
          <button
            className="boton boton-secundario"
            onClick={async () => {
              const antes = await desmarcarTodo()
              avisar('Lista desmarcada', () => restaurarEstadoLista(antes))
            }}
          >
            Desmarcar todo (nueva compra)
          </button>
        )}
        {datos.estado.sueltos.some((s) => s.estado === 'comprado') && (
          <button
            className="boton boton-secundario"
            onClick={async () => {
              const antes = await quitarSueltosComprados()
              avisar('Quitado lo suelto ya comprado', () => restaurarEstadoLista(antes))
            }}
          >
            Quitar lo suelto ya comprado
          </button>
        )}
        <p className="pie">Se compra lo que pone el plan: si un alimento está en cocido, la app aún no lo pasa a crudo. Las recetas se desglosan en sus ingredientes.</p>
      </section>
    </main>
  )
}

/** Acceso desde la pestaña Plan, con lo que queda por comprar. */
export function TarjetaCompra({ hoy, alAbrir }: { hoy: string; alAbrir: () => void }) {
  const datos = useConsulta(() => datosLista(hoy), [hoy])
  const pendientes = datos ? filasCompra(datos.elementos, datos.estado.marcas, datos.estado.sueltos).filter((f) => !f.estado).length : 0
  return (
    <button className="boton boton-secundario" onClick={alAbrir}>
      🛒 Lista de la compra{pendientes ? ` (${pendientes} por comprar)` : ''}
    </button>
  )
}
