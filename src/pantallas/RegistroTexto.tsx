/**
 * Registro por texto y voz (IMP-05, F-05, P-08 simplificada): escribes o dictas,
 * la app propone alimento y cantidad para cada cosa y confirmas.
 */
import { useRef, useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { etiquetaFecha } from '../core/fechas'
import { formatoNumero, redondearGramos } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import { useDictado } from '../dispositivo/voz'
import type { Alimento } from '../db/db'
import { calcularCantidad, eliminarEntradas } from '../db/diario'
import { anadirPropuestas, cantidadPara, emparejarNombre, interpretarYEmparejar, propuestaValida, type Propuesta } from '../db/registroTexto'
import { useAvisos } from '../ui/componentes'
import { aNumero, Segmentado } from '../ui/formulario'

const EJEMPLO = 'Ej.: 200 g de pollo, 70 de arroz y una cucharada de aceite'

export default function RegistroTexto({
  comidaInicial,
  fecha,
  hoy,
  reparto,
  alCerrar,
  alAnadido,
}: {
  comidaInicial: string
  fecha: string
  hoy: string
  reparto: ComidaReparto[]
  alCerrar: () => void
  alAnadido: (n: number) => void
}) {
  const { avisar } = useAvisos()
  const [texto, setTexto] = useState('')
  const [comidaId, setComidaId] = useState(comidaInicial)
  const [propuestas, setPropuestas] = useState<Propuesta[] | null>(null)
  const [cargando, setCargando] = useState(false)
  const porVoz = useRef(false)
  const base = useRef('')
  const voz = useDictado((t) => {
    porVoz.current = true
    setTexto((base.current ? base.current + ', ' : '') + t)
  })

  const interpretar = async () => {
    setCargando(true)
    setPropuestas(await interpretarYEmparejar(texto))
    setCargando(false)
  }
  const actualizar = (clave: string, cambios: Partial<Propuesta>) =>
    setPropuestas((ps) => ps && ps.map((p) => (p.clave === clave ? { ...p, ...cambios } : p)))

  const nombreComida = reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId

  if (propuestas) {
    const validas = propuestas.filter(propuestaValida)
    const total = validas.reduce((s, p) => {
      const m = macrosEntrada(calcularCantidad(p.alimento!, p.cantidad!, p.unidad).nutrientes)
      return { kcal: s.kcal + m.kcal, p: s.p + m.proteina, c: s.c + m.carbohidratos, g: s.g + m.grasa }
    }, { kcal: 0, p: 0, c: 0, g: 0 })
    const pendientes = propuestas.length - validas.length
    return (
      <main className="pantalla">
        <header className="pasos-cabecera">
          <button className="enlace" onClick={() => setPropuestas(null)}>
            ‹ Editar texto
          </button>
          <span className="sub">{etiquetaFecha(fecha, hoy)}</span>
        </header>
        <h2>Revisa y confirma</h2>
        {propuestas.length === 0 && <p className="sub">No he entendido ningún alimento. Vuelve y prueba con «200 g de pollo, un plátano…».</p>}
        {propuestas.map((p) => (
          <FilaPropuesta key={p.clave} p={p} alCambiar={(c) => actualizar(p.clave, c)} alQuitar={() => setPropuestas((ps) => ps && ps.filter((x) => x.clave !== p.clave))} />
        ))}
        {propuestas.length > 0 && (
          <section className="tarjeta">
            <p>
              <strong>{formatoNumero(total.kcal)} kcal</strong>
              <span className="sub">
                {' '}
                · P {formatoNumero(total.p)} · C {formatoNumero(total.c)} · G {formatoNumero(total.g)}
              </span>
            </p>
            {pendientes > 0 && <p className="aviso">{pendientes} sin completar: elige el alimento o indica la cantidad, o quítalo.</p>}
            <Segmentado opciones={reparto.map((c) => ({ id: c.id, texto: c.nombre }))} valor={comidaId} alCambiar={setComidaId} />
            <button
              className="boton"
              disabled={validas.length === 0 || pendientes > 0}
              onClick={async () => {
                const ids = await anadirPropuestas(propuestas, { fecha, comidaId }, porVoz.current ? 'voz' : 'texto')
                avisar(`${ids.length} alimento${ids.length === 1 ? '' : 's'} añadido${ids.length === 1 ? '' : 's'} a ${nombreComida} · ${formatoNumero(total.kcal)} kcal`, () => eliminarEntradas(ids))
                alAnadido(ids.length)
                alCerrar()
              }}
            >
              Añadir {validas.length} a {nombreComida}
            </button>
          </section>
        )}
      </main>
    )
  }

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCerrar}>
          ‹ Volver
        </button>
        <span className="sub">{etiquetaFecha(fecha, hoy)}</span>
      </header>
      <h2>Escribe o dicta lo que has comido</h2>
      <textarea className="texto" rows={4} placeholder={EJEMPLO} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Lo que has comido" />
      {voz.disponible ? (
        <button
          className="boton boton-secundario"
          disabled={voz.estado === 'permiso'}
          onClick={() => {
            if (voz.estado === 'parado') base.current = texto.trim()
            voz.alternar()
          }}
        >
          {voz.estado === 'escuchando' ? '■ Parar' : voz.estado === 'permiso' ? 'Pidiendo permiso…' : '🎙 Dictar'}
        </button>
      ) : (
        <p className="pie">También puedes usar el micrófono del teclado del iPhone.</p>
      )}
      {voz.error && <p className="aviso">{voz.error}</p>}
      <p className="pie">Separa con comas o «y». Entiende gramos («200 g», «70 de»), ml, litros y porciones («una cucharada», «2 huevos», «un vaso»).</p>
      <button className="boton" disabled={!texto.trim() || cargando || voz.estado === 'escuchando'} onClick={interpretar}>
        {cargando ? 'Buscando…' : 'Interpretar'}
      </button>
    </main>
  )
}

export function FilaPropuesta<P extends Propuesta>({ p, alCambiar, alQuitar, motivo }: { p: P; alCambiar: (c: Partial<P>) => void; alQuitar: () => void; motivo?: string }) {
  const [busq, setBusq] = useState(p.busqueda)
  const [textoCant, setTextoCant] = useState(p.cantidad !== undefined ? String(redondearGramos(p.cantidad)).replace('.', ',') : '')

  const elegir = (a: Alimento | undefined, alternativas = p.alternativas) => {
    // Si la cantidad venía de una porción, se recalcula con las referencias del nuevo alimento.
    const c = p.porcion && (p.nota || p.cantidad === undefined) ? cantidadPara({ porcion: p.porcion }, a) : { cantidad: p.cantidad, unidad: p.unidad, nota: p.nota }
    alCambiar({ alimento: a, alternativas, conocido: false, ...c } as Partial<P>)
    if (c.cantidad !== p.cantidad) setTextoCant(c.cantidad !== undefined ? String(redondearGramos(c.cantidad)).replace('.', ',') : '')
  }

  const valida = propuestaValida(p)
  const kcal = valida ? macrosEntrada(calcularCantidad(p.alimento!, p.cantidad!, p.unidad).nutrientes).kcal : undefined
  const icono = !p.alimento ? '❌' : p.cantidad === undefined ? '⚠️' : '✅'

  return (
    <section className="tarjeta propuesta" aria-label={`Elemento: ${p.original}`}>
      <div className="propuesta-cabecera">
        <span aria-hidden="true">{icono}</span>
        <span className="sub propuesta-original">«{p.original}»</span>
        <button className="enlace peligro" onClick={alQuitar} aria-label={`Quitar ${p.original}`}>
          Quitar
        </button>
      </div>
      {p.alternativas.length > 0 ? (
        <select
          className="campo"
          aria-label={`Alimento para ${p.original}`}
          value={p.alimento?.id ?? ''}
          onChange={(e) => elegir(p.alternativas.find((a) => a.id === e.target.value))}
        >
          {p.alternativas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nombre}
              {a.marca ? ` · ${a.marca}` : ''}
            </option>
          ))}
        </select>
      ) : (
        <p className="aviso">No lo encuentro en la base. Prueba con otro nombre:</p>
      )}
      <div className="propuesta-buscar">
        <input className="campo" value={busq} onChange={(e) => setBusq(e.target.value)} aria-label={`Buscar otro alimento para ${p.original}`} />
        <button
          className="chip"
          onClick={async () => {
            const r = await emparejarNombre(busq)
            elegir(r.alimento, r.alternativas)
          }}
        >
          Buscar
        </button>
      </div>
      <div className="propuesta-cantidad">
        <span className="campo-con-unidad">
          <input
            className="campo cantidad"
            inputMode="decimal"
            value={textoCant}
            placeholder="¿Cuánto?"
            aria-label={`Cantidad de ${p.original}`}
            onChange={(e) => {
              setTextoCant(e.target.value)
              alCambiar({ cantidad: aNumero(e.target.value), nota: undefined } as Partial<P>)
            }}
          />
          <span className="unidad">{p.unidad}</span>
        </span>
        {kcal !== undefined && <strong>{formatoNumero(kcal)} kcal</strong>}
      </div>
      {p.nota && <p className="pie">{p.nota}</p>}
      {motivo ? <p className="pie">{motivo}</p> : p.conocido && <p className="pie">Elegido porque ya lo has usado antes.</p>}
    </section>
  )
}
