/** Ajustes (CONF-02/03): preferencias, comidas, copia de seguridad, CSV y borrar datos. */
import { useEffect, useRef, useState } from 'react'
import { formatoNumero } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import { borrarTodosLosDatos, exportarDatos, importarDatos, leerCopia, marcarCopiaHecha, nombreArchivoCopia, resumirCopia, ultimaCopia, type CopiaDatos } from '../db/copia'
import { useConsulta } from '../db/diario'
import { comidaTieneEntradas, guardarReparto, leerReparto } from '../db/perfil'
import { compartirArchivo } from '../dispositivo/compartir'
import { useAvisos } from '../ui/componentes'
import { TarjetaEquivalencias } from './Equivalencias'
import { aNumero, Casilla, Segmentado } from '../ui/formulario'
import { aISO } from '../core/fechas'
import { generarCsv, type TipoCsv } from '../db/exportarCsv'
import { guardarPreferencias, leerPreferencias, type Tema } from '../db/preferencias'
import { guardarDiaRevision, leerDiaRevision } from '../db/revision'

export default function Ajustes({ alCambiarDatos }: { alCambiarDatos: () => void }) {
  return (
    <>
      <Preferencias />
      <EditorComidas />
      <TarjetaEquivalencias />
      <CopiaSeguridad alImportado={alCambiarDatos} />
      <ExportarCsv />
      <BorrarDatos alBorrado={alCambiarDatos} />
    </>
  )
}

// ── Comidas ──
function EditorComidas() {
  const { avisar } = useAvisos()
  const guardado = useConsulta(() => leerReparto(), [])
  const [lista, setLista] = useState<(ComidaReparto & { texto: string })[]>()
  const [aviso, setAviso] = useState<string>()
  useEffect(() => {
    if (guardado && !lista) setLista(guardado.map((c) => ({ ...c, texto: String(c.porcentaje).replace('.', ',') })))
  }, [guardado, lista])
  if (!lista || !guardado) return null

  const total = lista.reduce((s, c) => s + (aNumero(c.texto) ?? 0), 0)
  const cambiado = JSON.stringify(lista.map(({ texto, ...c }) => ({ ...c, porcentaje: aNumero(texto) ?? 0 }))) !== JSON.stringify(guardado)
  const valido = Math.abs(total - 100) < 0.01 && lista.every((c) => c.nombre.trim() && (aNumero(c.texto) ?? -1) >= 0)
  const cambiar = (i: number, cambios: Partial<ComidaReparto & { texto: string }>) => setLista(lista.map((c, j) => (j === i ? { ...c, ...cambios } : c)))
  const mover = (i: number, d: -1 | 1) => {
    const l = [...lista]
    ;[l[i], l[i + d]] = [l[i + d], l[i]]
    setLista(l)
  }

  return (
    <section className="tarjeta">
      <h2>Comidas</h2>
      <p className="sub">Nombre, orden y parte de tus calorías de cada comida. El total debe sumar 100 %.</p>
      {lista.map((c, i) => (
        <div key={c.id} className="fila-comida">
          <input className="campo" value={c.nombre} onChange={(e) => cambiar(i, { nombre: e.target.value })} aria-label={`Nombre de la comida ${i + 1}`} />
          <span className="campo-con-unidad porcentaje">
            <input className="campo" inputMode="decimal" value={c.texto} onChange={(e) => cambiar(i, { texto: e.target.value })} aria-label={`Porcentaje de ${c.nombre || `la comida ${i + 1}`}`} />
            <span className="unidad">%</span>
          </span>
          <button className="paso" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir ${c.nombre}`}>
            ↑
          </button>
          <button className="paso" disabled={i === lista.length - 1} onClick={() => mover(i, 1)} aria-label={`Bajar ${c.nombre}`}>
            ↓
          </button>
          <button
            className="paso"
            disabled={lista.length <= 1}
            aria-label={`Quitar ${c.nombre}`}
            onClick={async () => {
              if (guardado.some((g) => g.id === c.id) && (await comidaTieneEntradas(c.id))) {
                setAviso(`«${c.nombre}» tiene alimentos registrados y no se puede quitar (se perderían de la vista). Puedes ponerle 0 %.`)
                return
              }
              setAviso(undefined)
              setLista(lista.filter((_, j) => j !== i))
            }}
          >
            ×
          </button>
        </div>
      ))}
      <p className={Math.abs(total - 100) < 0.01 ? 'sub' : 'aviso'}>Total: {formatoNumero(total, Number.isInteger(Math.round(total * 10) / 10) ? 0 : 1)} %</p>
      {aviso && <p className="aviso">{aviso}</p>}
      <button
        className="boton boton-secundario"
        onClick={() => setLista([...lista, { id: `comida-${crypto.randomUUID().slice(0, 8)}`, nombre: 'Nueva comida', porcentaje: 0, texto: '0' }])}
      >
        ＋ Añadir comida
      </button>
      <button
        className="boton"
        disabled={!valido || !cambiado}
        onClick={async () => {
          await guardarReparto(lista.map(({ texto, ...c }) => ({ ...c, porcentaje: aNumero(texto)! })))
          setLista(undefined) // se recarga desde lo guardado
          avisar('Comidas guardadas')
        }}
      >
        Guardar comidas
      </button>
    </section>
  )
}

// ── Copia de seguridad ──
function compartirOBajar(copia: CopiaDatos) {
  return compartirArchivo(JSON.stringify(copia), nombreArchivoCopia(), 'application/json')
}

function haceDias(iso: string): string {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`
}

function CopiaSeguridad({ alImportado }: { alImportado: () => void }) {
  const { avisar } = useAvisos()
  const ultima = useConsulta(() => ultimaCopia(), [])
  const [trabajando, setTrabajando] = useState(false)
  return (
    <section className="tarjeta">
      <h2>Copia de seguridad</h2>
      <p className="sub">
        Tus datos solo están en este iPhone. Guarda una copia de vez en cuando (en Archivos, iCloud Drive o envíatela) por si borras la app o cambias de móvil.
      </p>
      <p className={!ultima || Date.now() - new Date(ultima).getTime() > 7 * 86400000 ? 'aviso' : 'sub'}>
        Última copia: {ultima ? haceDias(ultima) : 'nunca'}
      </p>
      <button
        className="boton"
        disabled={trabajando}
        onClick={async () => {
          setTrabajando(true)
          const copia = await exportarDatos()
          const r = await compartirOBajar(copia)
          setTrabajando(false)
          if (r === 'cancelado') return
          await marcarCopiaHecha()
          const res = resumirCopia(copia)
          avisar(`Copia creada: ${res.entradas} alimentos de ${res.dias} días y ${res.pesos} pesajes`)
        }}
      >
        Exportar copia
      </button>
      <RestaurarCopia alImportado={alImportado} />
    </section>
  )
}

/** Elegir un archivo de copia, ver qué contiene y fusionarlo. También se usa en la bienvenida. */
export function RestaurarCopia({ alImportado, texto = 'Importar una copia' }: { alImportado: () => void; texto?: string }) {
  const { avisar } = useAvisos()
  const entrada = useRef<HTMLInputElement>(null)
  const [copia, setCopia] = useState<CopiaDatos>()
  const [error, setError] = useState<string>()
  const r = copia ? resumirCopia(copia) : undefined
  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="Archivo de copia"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          const { copia: c, error: err } = leerCopia(await f.text())
          setError(err)
          setCopia(c)
        }}
      />
      <button className="boton boton-secundario" onClick={() => entrada.current?.click()}>
        {texto}
      </button>
      {error && <p className="aviso">{error}</p>}
      {copia && r && (
        <div className="tarjeta-interior">
          <p>
            Copia del {new Date(copia.exportadoEn).toLocaleDateString('es-ES')}: {r.entradas} alimentos registrados en {r.dias} días, {r.pesos} pesajes, {r.alimentos} alimentos propios, {r.favoritos} favoritos, {r.habituales} comidas habituales, {r.pasos} días de pasos, {r.entrenos} entrenamientos y {r.recetas} recetas.
          </p>
          <p className="sub">Se añadirá lo que falte y se conservará todo lo que ya tienes en el móvil (nada se borra).</p>
          <button
            className="boton"
            onClick={async () => {
              const n = await importarDatos(copia)
              setCopia(undefined)
              avisar(`Copia importada (${n} registros añadidos o actualizados)`)
              alImportado()
            }}
          >
            Importar
          </button>
          <button className="boton boton-secundario" onClick={() => setCopia(undefined)}>
            Cancelar
          </button>
        </div>
      )}
    </>
  )
}

// ── Borrar datos ──
function BorrarDatos({ alBorrado }: { alBorrado: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const [confirmacion, setConfirmacion] = useState('')
  return (
    <section className="tarjeta">
      <h2>Borrar todos los datos</h2>
      {!abierto ? (
        <button className="boton boton-peligro" onClick={() => setAbierto(true)}>
          Borrar todos mis datos…
        </button>
      ) : (
        <>
          <p className="aviso">
            Se borrarán de este iPhone tu perfil, objetivos, comidas registradas, pesos, favoritos y alimentos propios. <strong>No se puede deshacer.</strong> Exporta antes una copia si quieres conservarlos.
          </p>
          <label className="campo-grupo">
            <span className="campo-etiqueta">Escribe BORRAR para confirmar</span>
            <input className="campo" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} autoCapitalize="characters" />
          </label>
          <button
            className="boton boton-peligro"
            disabled={confirmacion.trim().toUpperCase() !== 'BORRAR'}
            onClick={async () => {
              await borrarTodosLosDatos()
              alBorrado()
            }}
          >
            Borrar definitivamente
          </button>
          <button
            className="boton boton-secundario"
            onClick={() => {
              setAbierto(false)
              setConfirmacion('')
            }}
          >
            Cancelar
          </button>
        </>
      )}
    </section>
  )
}

// ── Preferencias (CONF-02) ──
const TEMAS: { id: Tema; texto: string }[] = [
  { id: 'oscuro', texto: 'Oscuro' },
  { id: 'claro', texto: 'Claro' },
  { id: 'auto', texto: 'Automático' },
]
const DIAS_REVISION = ['D', 'L', 'M', 'X', 'J', 'V', 'S']
const NOMBRE_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function Preferencias() {
  const prefs = useConsulta(() => leerPreferencias(), [])
  const dia = useConsulta(() => leerDiaRevision(), [])
  if (!prefs || dia === undefined) return null
  return (
    <section className="tarjeta" aria-label="Preferencias">
      <h2>Preferencias</h2>
      <p className="sub">Tema</p>
      <Segmentado opciones={TEMAS} valor={prefs.tema} alCambiar={(t) => guardarPreferencias({ tema: t })} />
      {prefs.tema === 'auto' && <p className="pie">Sigue el modo claro u oscuro del iPhone.</p>}
      <p className="sub">En el resumen de Hoy, además de proteínas, carbohidratos y grasas:</p>
      <Casilla marcada={prefs.verFibra} alCambiar={(v) => guardarPreferencias({ verFibra: v })}>
        Barra de fibra
      </Casilla>
      <Casilla marcada={prefs.verNetos} alCambiar={(v) => guardarPreferencias({ verNetos: v })}>
        Carbohidratos netos (sin la fibra, solo informativo)
      </Casilla>
      <p className="sub">Día de la revisión semanal</p>
      <Segmentado opciones={DIAS_REVISION.map((t, i) => ({ id: String(i), texto: t }))} valor={String(dia)} alCambiar={(v) => guardarDiaRevision(Number(v))} />
      <p className="pie">El aviso sale en Hoy cada {NOMBRE_DIA[dia]}. El porcentaje que se cuenta de tus entrenos está en «Mi objetivo».</p>
    </section>
  )
}

// ── Exportar a CSV (CONF-03) ──
const CSVS: { id: TipoCsv; texto: string }[] = [
  { id: 'diario', texto: 'Diario' },
  { id: 'peso', texto: 'Peso' },
  { id: 'entrenos', texto: 'Entrenos' },
]

function ExportarCsv() {
  const { avisar } = useAvisos()
  return (
    <section className="tarjeta">
      <h2>Exportar a CSV</h2>
      <p className="sub">Una tabla para abrir en Numbers o Excel. No es una copia de seguridad: para eso usa la copia de arriba.</p>
      <div className="botones-fila">
        {CSVS.map((c) => (
          <button
            key={c.id}
            className="boton boton-secundario"
            onClick={async () => {
              const { texto, filas } = await generarCsv(c.id)
              if (filas === 0) {
                avisar(`No hay datos de ${c.texto.toLowerCase()} que exportar`)
                return
              }
              const r = await compartirArchivo(texto, `${c.id}-${aISO(new Date())}.csv`, 'text/csv')
              if (r !== 'cancelado') avisar(`${c.texto}: ${filas} filas exportadas`)
            }}
          >
            {c.texto}
          </button>
        ))}
      </div>
    </section>
  )
}
