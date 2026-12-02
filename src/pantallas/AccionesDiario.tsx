/** Acciones del diario (entrega 5): menús de comida y de día, selección múltiple, destino, registro rápido. */
import { useEffect, useState } from 'react'
import { etiquetaFecha, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import {
  anadirManual,
  copiarDiaAlPortapapeles,
  copiarEntradas,
  devolverEntradas,
  eliminarEntradas,
  idsDe,
  kcalManual,
  leerPortapapeles,
  moverEntradas,
  pegarDia,
  repetirComidaDeAyer,
  restaurarEntradas,
  type Destino,
} from '../db/diario'
import { eliminarHabitual, guardarComidaHabitual } from '../db/habitual'
import { copiarAlPlan, vaciarPlan } from '../db/planificadas'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { Campo, CampoNumero, Segmentado } from '../ui/formulario'

const plural = (n: number, s: string, p = s + 's') => `${n} ${n === 1 ? s : p}`

/** Elegir día y comida de destino. */
export function HojaDestino({
  abierta,
  titulo,
  inicial,
  hoy,
  reparto,
  alCerrar,
  alElegir,
  sinComida = false,
  atajos = [-1, 0, 1],
}: {
  abierta: boolean
  titulo: string
  inicial: Destino
  hoy: string
  reparto: ComidaReparto[]
  alCerrar: () => void
  alElegir: (d: Destino) => void
  /** Solo elegir el día (copiar un día entero). */
  sinComida?: boolean
  /** Días respecto a hoy que salen como atajo. */
  atajos?: number[]
}) {
  const [fecha, setFecha] = useState(inicial.fecha)
  const [comidaId, setComidaId] = useState(inicial.comidaId)
  useEffect(() => {
    if (abierta) {
      setFecha(inicial.fecha)
      setComidaId(inicial.comidaId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierta])
  return (
    <HojaInferior abierta={abierta} titulo={titulo} alCerrar={alCerrar}>
      <Campo grupo etiqueta="Día">
        <div className="atajos-fecha">
          {atajos.map((n) => {
            const d = sumarDias(hoy, n)
            return (
              <button key={n} type="button" className={`chip ${fecha === d ? 'activo' : ''}`} onClick={() => setFecha(d)}>
                {etiquetaFecha(d, hoy)}
              </button>
            )
          })}
        </div>
        <input className="campo" type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} aria-label="Fecha de destino" />
      </Campo>
      {!sinComida && (
        <Campo grupo etiqueta="Comida">
          <Segmentado opciones={reparto.map((c) => ({ id: c.id, texto: c.nombre }))} valor={comidaId} alCambiar={setComidaId} />
        </Campo>
      )}
      <button className="boton" onClick={() => alElegir({ fecha, comidaId })}>
        {titulo} · {etiquetaFecha(fecha, hoy)}
        {sinComida ? '' : `, ${reparto.find((c) => c.id === comidaId)?.nombre}`}
      </button>
    </HojaInferior>
  )
}

/** Menú ⋯ de una comida. */
export function HojaMenuComida({
  comida,
  fecha,
  hoy,
  reparto,
  alCerrar,
  alSeleccionar,
}: {
  comida: { id: string; nombre: string; numEntradas: number; numPlanificadas?: number } | null
  fecha: string
  hoy: string
  reparto: ComidaReparto[]
  alCerrar: () => void
  alSeleccionar: (comidaId: string) => void
}) {
  const { avisar } = useAvisos()
  const [copiar, setCopiar] = useState<false | 'diario' | 'plan'>(false)
  const [guardar, setGuardar] = useState(false)
  const [nombreHabitual, setNombreHabitual] = useState('')
  const [abiertaPara, setAbiertaPara] = useState<string>()
  if (comida && abiertaPara !== comida.id) {
    setAbiertaPara(comida.id)
    setGuardar(false)
    setNombreHabitual(`Mi ${comida.nombre.toLowerCase()}`)
  }
  if (!comida) {
    if (abiertaPara !== undefined) setAbiertaPara(undefined)
    return null
  }
  if (guardar) {
    return (
      <HojaInferior abierta titulo="Guardar como comida habitual" alCerrar={alCerrar}>
        <Campo etiqueta="Nombre">
          <input className="campo" value={nombreHabitual} onChange={(e) => setNombreHabitual(e.target.value)} />
        </Campo>
        <p className="sub">Se guardan los {plural(comida.numEntradas, 'alimento')} de {comida.nombre.toLowerCase()} con sus cantidades. Luego la añades entera desde Añadir.</p>
        <button
          className="boton"
          onClick={async () => {
            const c = await guardarComidaHabitual(nombreHabitual, fecha, comida.id)
            alCerrar()
            avisar(`Guardada: ${c.nombre}`, () => eliminarHabitual(c.id))
          }}
        >
          Guardar
        </button>
      </HojaInferior>
    )
  }
  return (
    <>
      <HojaInferior abierta={!copiar} titulo={comida.nombre} alCerrar={alCerrar}>
        <button
          className="boton boton-secundario"
          onClick={async () => {
            const nuevas = await repetirComidaDeAyer(fecha, comida.id)
            alCerrar()
            if (nuevas.length === 0) avisar(`Ayer no registraste nada en ${comida.nombre}`)
            else avisar(`${plural(nuevas.length, 'alimento')} de ayer añadidos`, () => eliminarEntradas(nuevas))
          }}
        >
          Repetir de ayer
        </button>
        <button className="boton boton-secundario" disabled={comida.numEntradas === 0} onClick={() => setCopiar('diario')}>
          Copiar a…
        </button>
        <button className="boton boton-secundario" disabled={comida.numEntradas === 0} onClick={() => setCopiar('plan')}>
          Planificar en otro día…
        </button>
        <button
          className="boton boton-secundario"
          disabled={comida.numEntradas === 0}
          onClick={() => {
            alCerrar()
            alSeleccionar(comida.id)
          }}
        >
          Seleccionar varios
        </button>
        <button className="boton boton-secundario" disabled={comida.numEntradas === 0} onClick={() => setGuardar(true)}>
          Guardar como comida habitual
        </button>
        <button
          className="boton boton-peligro"
          disabled={comida.numEntradas === 0}
          onClick={async () => {
            const ids = await idsDe(fecha, comida.id)
            await eliminarEntradas(ids)
            alCerrar()
            avisar(`${comida.nombre} vaciada (${plural(ids.length, 'alimento')})`, () => restaurarEntradas(ids))
          }}
        >
          Vaciar {comida.nombre.toLowerCase()}
        </button>
        {(comida.numPlanificadas ?? 0) > 0 && (
          <button
            className="boton boton-peligro"
            onClick={async () => {
              const ids = await vaciarPlan(fecha, comida.id)
              alCerrar()
              avisar(`Quitado lo planificado de ${comida.nombre.toLowerCase()} (${plural(ids.length, 'alimento')})`, () => restaurarEntradas(ids))
            }}
          >
            Quitar lo planificado
          </button>
        )}
      </HojaInferior>
      <HojaDestino
        abierta={copiar !== false}
        titulo={copiar === 'plan' ? 'Planificar' : 'Copiar'}
        atajos={copiar === 'plan' ? [0, 1, 2] : undefined}
        inicial={{ fecha: sumarDias(fecha, 1), comidaId: comida.id }}
        hoy={hoy}
        reparto={reparto}
        alCerrar={() => {
          setCopiar(false)
          alCerrar()
        }}
        alElegir={async (d) => {
          const ids = await idsDe(fecha, comida.id)
          const plan = copiar === 'plan'
          const nuevas = plan ? await copiarAlPlan(ids, d) : await copiarEntradas(ids, d)
          setCopiar(false)
          alCerrar()
          avisar(`${plural(nuevas.length, 'alimento')} ${plan ? 'planificados para' : 'copiados a'} ${etiquetaFecha(d.fecha, hoy)}`, () => eliminarEntradas(nuevas))
        }}
      />
    </>
  )
}

/** Menú ⋯ del día: copiar, pegar, vaciar. */
export function HojaMenuDia({ abierta, fecha, hoy, numEntradas, alCerrar }: { abierta: boolean; fecha: string; hoy: string; numEntradas: number; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [portapapeles, setPortapapeles] = useState<string>()
  const [confirmarVaciar, setConfirmarVaciar] = useState(false)
  const [preguntarPegar, setPreguntarPegar] = useState(false)
  useEffect(() => {
    if (abierta) leerPortapapeles().then(setPortapapeles)
    setConfirmarVaciar(false)
    setPreguntarPegar(false)
  }, [abierta])

  const pegar = async (modo: 'anadir' | 'sustituir') => {
    if (!portapapeles) return
    const r = await pegarDia(portapapeles, fecha, modo)
    alCerrar()
    avisar(`${plural(r.nuevas.length, 'alimento')} pegados`, async () => {
      await eliminarEntradas(r.nuevas)
      await restaurarEntradas(r.borradas)
    })
  }

  return (
    <HojaInferior abierta={abierta} titulo={etiquetaFecha(fecha, hoy)} alCerrar={alCerrar}>
      {!confirmarVaciar && !preguntarPegar && (
        <>
          <button
            className="boton boton-secundario"
            disabled={numEntradas === 0}
            onClick={async () => {
              const n = await copiarDiaAlPortapapeles(fecha)
              alCerrar()
              avisar(`Día copiado (${plural(n, 'alimento')}). Ve a otro día y elige «Pegar día».`)
            }}
          >
            Copiar día
          </button>
          <button
            className="boton boton-secundario"
            disabled={!portapapeles || portapapeles === fecha}
            onClick={() => (numEntradas > 0 ? setPreguntarPegar(true) : pegar('anadir'))}
          >
            Pegar día{portapapeles && portapapeles !== fecha ? ` (de ${etiquetaFecha(portapapeles, hoy).toLowerCase()})` : ''}
          </button>
          <button className="boton boton-peligro" disabled={numEntradas === 0} onClick={() => setConfirmarVaciar(true)}>
            Vaciar día
          </button>
        </>
      )}
      {preguntarPegar && (
        <>
          <p className="sub">Este día ya tiene {plural(numEntradas, 'alimento')}. ¿Qué quieres hacer?</p>
          <button className="boton" onClick={() => pegar('anadir')}>
            Añadir a lo que hay
          </button>
          <button className="boton boton-peligro" onClick={() => pegar('sustituir')}>
            Sustituir lo que hay
          </button>
        </>
      )}
      {confirmarVaciar && (
        <>
          <p className="sub">Se quitarán los {plural(numEntradas, 'alimento')} de este día. Podrás deshacerlo justo después.</p>
          <button
            className="boton boton-peligro"
            onClick={async () => {
              const ids = await idsDe(fecha)
              await eliminarEntradas(ids)
              alCerrar()
              avisar(`Día vaciado (${plural(ids.length, 'alimento')})`, () => restaurarEntradas(ids))
            }}
          >
            Sí, vaciar el día
          </button>
          <button className="boton boton-secundario" onClick={() => setConfirmarVaciar(false)}>
            Cancelar
          </button>
        </>
      )}
    </HojaInferior>
  )
}

/** Barra de acciones de la selección múltiple. */
export function BarraSeleccion({
  ids,
  fecha,
  hoy,
  reparto,
  comidaInicial,
  alTerminar,
}: {
  ids: string[]
  fecha: string
  hoy: string
  reparto: ComidaReparto[]
  comidaInicial: string
  alTerminar: () => void
}) {
  const { avisar } = useAvisos()
  const [destino, setDestino] = useState<'mover' | 'copiar' | null>(null)
  return (
    <>
      <div className="barra-seleccion" role="toolbar" aria-label="Acciones de la selección">
        <span>{plural(ids.length, 'seleccionado')}</span>
        <button className="enlace" disabled={ids.length === 0} onClick={() => setDestino('mover')}>
          Mover
        </button>
        <button className="enlace" disabled={ids.length === 0} onClick={() => setDestino('copiar')}>
          Copiar
        </button>
        <button
          className="enlace peligro"
          disabled={ids.length === 0}
          onClick={async () => {
            await eliminarEntradas(ids)
            avisar(`${plural(ids.length, 'alimento')} eliminados`, () => restaurarEntradas(ids))
            alTerminar()
          }}
        >
          Eliminar
        </button>
        <button className="enlace" onClick={alTerminar}>
          Cancelar
        </button>
      </div>
      <HojaDestino
        abierta={destino !== null}
        titulo={destino === 'mover' ? 'Mover' : 'Copiar'}
        inicial={{ fecha, comidaId: comidaInicial }}
        hoy={hoy}
        reparto={reparto}
        alCerrar={() => setDestino(null)}
        alElegir={async (d) => {
          if (destino === 'mover') {
            const previas = await moverEntradas(ids, d)
            avisar(`${plural(ids.length, 'alimento')} movidos`, () => devolverEntradas(previas))
          } else {
            const nuevas = await copiarEntradas(ids, d)
            avisar(`${plural(nuevas.length, 'alimento')} copiados`, () => eliminarEntradas(nuevas))
          }
          setDestino(null)
          alTerminar()
        }}
      />
    </>
  )
}

/** Registro rápido (P-10, ALI-07): kcal y macros a mano (restaurante, sin datos). */
export function HojaRegistroRapido({ abierta, destino, nombreComida, alCerrar }: { abierta: boolean; destino: Destino; nombreComida: string; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [nombre, setNombre] = useState('')
  const [kcal, setKcal] = useState<number>()
  const [proteina, setProteina] = useState<number>()
  const [carbohidratos, setCarbohidratos] = useState<number>()
  const [grasa, setGrasa] = useState<number>()
  const [clave, setClave] = useState(0)
  useEffect(() => {
    if (abierta) {
      setNombre('')
      setKcal(undefined)
      setProteina(undefined)
      setCarbohidratos(undefined)
      setGrasa(undefined)
      setClave((c) => c + 1) // reinicia los campos numéricos
    }
  }, [abierta])
  const total = kcalManual({ kcal, proteina, carbohidratos, grasa })
  return (
    <HojaInferior abierta={abierta} titulo={`Registro rápido · ${nombreComida}`} alCerrar={alCerrar}>
      <div key={clave}>
        <Campo etiqueta="Nombre (opcional)">
          <input className="campo" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Menú del día" />
        </Campo>
        <CampoNumero etiqueta="Calorías" unidad="kcal" valor={kcal} alCambiar={setKcal} ayuda="Si la dejas vacía se calcula con los macros." />
        <CampoNumero etiqueta="Proteínas (opcional)" unidad="g" valor={proteina} alCambiar={setProteina} />
        <CampoNumero etiqueta="Carbohidratos (opcional)" unidad="g" valor={carbohidratos} alCambiar={setCarbohidratos} />
        <CampoNumero etiqueta="Grasas (opcional)" unidad="g" valor={grasa} alCambiar={setGrasa} />
      </div>
      {total !== undefined && kcal === undefined && <p className="sub">≈ {formatoNumero(total)} kcal según los macros</p>}
      <button
        className="boton"
        disabled={total === undefined || total < 0 || total > 10000}
        onClick={async () => {
          const e = await anadirManual({ nombre, kcal, proteina, carbohidratos, grasa }, destino)
          avisar(`Añadido a ${nombreComida} · ${formatoNumero(e.nutrientes.kcal)} kcal`, () => eliminarEntradas([e.id]))
          alCerrar()
        }}
      >
        Añadir a {nombreComida}
      </button>
    </HojaInferior>
  )
}
