/**
 * Importar .md (P-07 Importar y P-08 Vista previa): planes (fase 3), recetas, objetivos y alimentos.
 * Archivo o texto pegado → lectura → emparejado con la base → vista previa → confirmar (con deshacer).
 */
import { useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { validarEtiqueta, type DatosEtiqueta } from '../core/etiqueta'
import { type ElementoListaMd, difiereMas10, exportarRecetasMd, fechasPlan, inicioPropuesto, instruccionesChat, leerMd, planSinFecha } from '../core/importarMd'
import { aISO, etiquetaFecha } from '../core/fechas'
import type { ComidaReparto } from '../core/objetivos'
import { deshacerPlan, fechasConPlan, importarPlan, kcalBase, prepararPlan, problemasPlan, type ComidaPreparada, type PlanPreparado } from '../db/importarPlan'
import { escalar, formatoNumero, type Nutrientes } from '../core/nutricion'
import { pesoBase, pesoRacion, por100g, totales } from '../core/recetas'
import { compartirArchivo } from '../dispositivo/compartir'
import { calcularCantidad, useConsulta } from '../db/diario'
import {
  aplicarObjetivos,
  datosDe,
  deshacerAlimentos,
  deshacerObjetivos,
  deshacerRecetas,
  erroresAlimento,
  importarAlimentos,
  importarRecetas,
  prepararObjetivos,
  prepararRecetas,
  problemasReceta,
  type ObjetivosPreparados,
  type PropuestaImportada,
  type RecetaPreparada,
} from '../db/importar'
import { leerReparto, objetivoVigente } from '../db/perfil'
import { actualizarPreferenciasChat, datosInstrucciones, datosResumenChat, leerListaExcluidos, leerPreferenciasChat, partidosRecientes, type PreferenciasChat } from '../db/chat'
import { resumenChat } from '../core/chat'
import { importarLista, restaurarEstadoLista } from '../db/compra'
import { propuestaValida } from '../db/registroTexto'
import { listarRecetas } from '../db/recetas'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { Campo, Casilla } from '../ui/formulario'
import { FilaPropuesta } from './RegistroTexto'

type Preparado =
  | { tipo: 'plan'; plan: PlanPreparado }
  | { tipo: 'receta'; recetas: RecetaPreparada[] }
  | { tipo: 'objetivos'; nombre?: string; p: ObjetivosPreparados }
  | { tipo: 'alimentos'; lista: DatosEtiqueta[] }
  | { tipo: 'lista'; nombre?: string; elementos: ElementoListaMd[] }

const PLACEHOLDER = `---
tipo: plan
---
# Lunes
## Desayuno · 450 kcal · P 20 g · C 60 g · G 12 g
- Copos de avena: 60 g
- Leche semidesnatada: 250 ml`

const macros = (n: Nutrientes) => {
  const m = macrosEntrada(n)
  return `${formatoNumero(m.kcal)} kcal · P ${formatoNumero(m.proteina)} · C ${formatoNumero(m.carbohidratos)} · G ${formatoNumero(m.grasa)}`
}

export default function Importar({ alCerrar, alListaImportada }: { alCerrar: () => void; /** Tras importar una lista de la compra (para ir a verla). */ alListaImportada?: () => void }) {
  const { avisar } = useAvisos()
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string>()
  const [noEntendidas, setNoEntendidas] = useState<string[]>([])
  const [prep, setPrep] = useState<Preparado | null>(null)
  const [cargando, setCargando] = useState(false)
  const [instrucciones, setInstrucciones] = useState<string>()
  const [hoy] = useState(() => aISO(new Date()))
  const datos = useConsulta(async () => ({ objetivo: await objetivoVigente(), reparto: await leerReparto() }), [])

  const leer = async (t: string) => {
    setError(undefined)
    const l = leerMd(t)
    setNoEntendidas(l.noEntendidas)
    if (!l.doc) {
      setError(l.error)
      return
    }
    setCargando(true)
    try {
      if (l.doc.tipo === 'plan') setPrep({ tipo: 'plan', plan: await prepararPlan(l.doc.plan, l.nombre) })
      else if (l.doc.tipo === 'receta') setPrep({ tipo: 'receta', recetas: await prepararRecetas(l.doc.recetas) })
      else if (l.doc.tipo === 'objetivos') setPrep({ tipo: 'objetivos', nombre: l.nombre, p: await prepararObjetivos(l.doc.objetivos) })
      else if (l.doc.tipo === 'lista') setPrep({ tipo: 'lista', nombre: l.nombre, elementos: l.doc.lista })
      else setPrep({ tipo: 'alimentos', lista: l.doc.alimentos })
    } finally {
      setCargando(false)
    }
  }

  const copiar = async (t: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(t)
      setInstrucciones(undefined)
      avisar(aviso)
    } catch {
      setInstrucciones(t)
    }
  }
  // Los textos se preparan antes del toque: en iOS, copiar después de esperar a la base pierde el permiso.
  const textosChat = useConsulta(async () => ({ instrucciones: instruccionesChat(await datosInstrucciones(hoy)), resumen: resumenChat(await datosResumenChat(hoy)) }), [hoy])
  const copiarInstrucciones = () => textosChat && copiar(textosChat.instrucciones, 'Instrucciones copiadas: pégalas en el chat y escribe al final lo que quieres')
  const copiarResumen = () => textosChat && copiar(textosChat.resumen, 'Resumen copiado: pégalo en el chat y escribe al final lo que quieres')

  if (prep) {
    return (
      <main className="pantalla">
        <header className="pasos-cabecera">
          <button className="enlace" onClick={() => setPrep(null)}>
            ‹ Volver al texto
          </button>
          <span className="sub">Vista previa</span>
        </header>
        {prep.tipo === 'plan' && (
          <VistaPlan plan={prep.plan} hoy={hoy} objetivo={datos?.objetivo} reparto={datos?.reparto ?? []} alCambiar={(plan) => setPrep({ tipo: 'plan', plan })} alHecho={alCerrar} />
        )}
        {prep.tipo === 'receta' && <VistaRecetas recetas={prep.recetas} alCambiar={(recetas) => setPrep({ tipo: 'receta', recetas })} alHecho={alCerrar} />}
        {prep.tipo === 'objetivos' && <VistaObjetivos nombre={prep.nombre} p={prep.p} actual={datos?.objetivo} alHecho={alCerrar} />}
        {prep.tipo === 'alimentos' && <VistaAlimentos lista={prep.lista} alHecho={alCerrar} />}
        {prep.tipo === 'lista' && <VistaLista nombre={prep.nombre} elementos={prep.elementos} alHecho={alListaImportada ?? alCerrar} />}
        <LineasNoEntendidas lineas={noEntendidas} />
      </main>
    )
  }

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCerrar}>
          ‹ Volver
        </button>
        <span className="sub">Importar</span>
      </header>
      <h2>Importar un archivo .md</h2>
      <p className="sub">Un <strong>menú</strong> de uno o varios días, recetas, los objetivos de una dieta, alimentos con su etiqueta o una lista de la compra. Puedes generarlo con cualquier chat de IA, escribirlo a mano o pasar lo que te dé tu nutricionista.</p>
      <label className="boton boton-secundario">
        📄 Elegir archivo
        <input
          type="file"
          accept=".md,.markdown,.txt,text/markdown,text/plain"
          hidden
          aria-label="Elegir archivo .md"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            const t = await f.text()
            setTexto(t)
            await leer(t)
          }}
        />
      </label>
      <textarea className="texto" rows={8} placeholder={PLACEHOLDER} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Texto del archivo" />
      {error && <p className="aviso">{error}</p>}
      <button className="boton" disabled={!texto.trim() || cargando} onClick={() => leer(texto)}>
        {cargando ? 'Buscando en la base…' : 'Leer'}
      </button>
      <section className="tarjeta">
        <h2>¿Cómo se lo pido a un chat?</h2>
        <p className="sub">Copia las instrucciones, pégalas en el chat y escribe al final lo que quieres («un menú de 7 días», «una receta de lentejas para 4», «los objetivos de esta dieta: …»). Copia su respuesta y pégala aquí.</p>
        <button className="boton boton-secundario" disabled={!textosChat} onClick={copiarInstrucciones}>
          📋 Copiar instrucciones para tu chat
        </button>
        <button className="boton boton-secundario" disabled={!textosChat} onClick={copiarResumen}>
          📊 Copiar resumen para tu chat
        </button>
        {instrucciones && (
          <>
            <p className="pie">No se ha podido copiar solo: selecciona el texto y cópialo.</p>
            <textarea className="texto" rows={8} readOnly value={instrucciones} aria-label="Texto para tu chat" />
          </>
        )}
        <p className="pie">
          Las instrucciones llevan tu objetivo, tus comidas, lo que no tomas y tus días de partido. El resumen, tus medias de los últimos 14 días (comida, peso, entreno y pasos) para pedirle
          que revise cómo vas. Ninguno lleva tu nombre ni tu fecha de nacimiento.
        </p>
      </section>
      <PreferenciasParaChat hoy={hoy} />
    </main>
  )
}

const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

/** Lo que no tomas y tus días de partido: van en las instrucciones (y luego en el generador de menús). */
function PreferenciasParaChat({ hoy }: { hoy: string }) {
  const { avisar } = useAvisos()
  const [version, setVersion] = useState(0)
  const datos = useConsulta(async () => ({ prefs: await leerPreferenciasChat(), partidos: await partidosRecientes(hoy) }), [version])
  const [excluidos, setExcluidos] = useState<string | null>(null)
  if (!datos) return null
  const dias = datos.prefs.diasPartido ?? datos.partidos.detectados
  const guardar = async (cambios: Partial<PreferenciasChat>) => {
    await actualizarPreferenciasChat(cambios)
    setVersion((v) => v + 1)
  }
  const alternarDia = (d: number) => guardar({ diasPartido: dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d] })
  const texto = excluidos ?? datos.prefs.excluidos.join(', ')
  return (
    <section className="tarjeta">
      <h2>Para tu chat</h2>
      <Campo etiqueta="Alimentos que no tomas" ayuda="Separados por comas. El chat no los pondrá en tus menús.">
        <input
          type="text"
          value={texto}
          placeholder="gambas, cilantro…"
          onChange={(e) => setExcluidos(e.target.value)}
          onBlur={async () => {
            if (excluidos === null) return
            await guardar({ excluidos: leerListaExcluidos(excluidos) })
            setExcluidos(null)
            avisar('Guardado')
          }}
        />
      </Campo>
      <Campo etiqueta="Días de partido" grupo ayuda={datos.prefs.diasPartido ? 'Elegidos por ti.' : datos.partidos.detectados.length ? 'Sacados de tus partidos de las últimas 8 semanas.' : 'Sin partidos repetidos en las últimas 8 semanas: márcalos si quieres.'}>
        <div className="atajos-fecha">
          {DIAS_SEMANA.map((l, i) => (
            <button key={l} className={`chip ${dias.includes(i + 1) ? 'activo' : ''}`} aria-pressed={dias.includes(i + 1)} aria-label={`Partido el ${DIAS_LARGOS[i]}`} onClick={() => alternarDia(i + 1)}>
              {l}
            </button>
          ))}
        </div>
      </Campo>
    </section>
  )
}

function LineasNoEntendidas({ lineas }: { lineas: string[] }) {
  if (!lineas.length) return null
  return (
    <section className="tarjeta">
      <h2>Líneas que no he entendido</h2>
      <p className="sub">No se importan. Si alguna importa, vuelve al texto y corrígela (p. ej. «- Sal: 2 g»).</p>
      <ul className="lineas-raras">
        {lineas.map((l, i) => (
          <li key={i}>
            <code>{l}</code>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ── Recetas ────────────────────────────────────────────────────────────────

function motivoDe(p: PropuestaImportada): string | undefined {
  const partes: string[] = []
  if (p.estado === 'recordado') partes.push('Recordado de otra importación.')
  else if (p.estado === 'dudoso') partes.push('Comprueba que sea este.')
  if (propuestaValida(p) && p.valores?.kcal !== undefined) {
    const n = calcularCantidad(p.alimento!, p.cantidad!, p.unidad).nutrientes
    if (difiereMas10(p.valores, n)) partes.push(`⚠️ El archivo dice ${formatoNumero(p.valores.kcal)} kcal; con la base salen ${formatoNumero(macrosEntrada(n).kcal)} kcal.`)
  }
  return partes.length ? partes.join(' ') : undefined
}

function VistaRecetas({ recetas, alCambiar, alHecho }: { recetas: RecetaPreparada[]; alCambiar: (r: RecetaPreparada[]) => void; alHecho: () => void }) {
  const { avisar } = useAvisos()
  const cambiarReceta = (clave: string, f: (r: RecetaPreparada) => RecetaPreparada) => alCambiar(recetas.map((r) => (r.clave === clave ? f(r) : r)))
  const bloqueadas = recetas.filter((r) => problemasReceta(r).length).length
  return (
    <>
      <h2>
        {recetas.length === 1 ? '1 receta' : `${recetas.length} recetas`} · revisa los ingredientes
      </h2>
      <p className="pie">✅ seguro · ⚠️ falta la cantidad · ❌ sin alimento. Lo que cambies se recordará para el próximo archivo.</p>
      {recetas.map((r) => {
        const d = datosDe(r)
        const problemas = problemasReceta(r)
        const hayNutrientes = d.ingredientes.length > 0
        const racion = hayNutrientes ? pesoRacion(d) : undefined
        return (
          <section key={r.clave} className="bloque-importado" aria-label={`Receta: ${r.nombre}`}>
            <div className="comida-cabecera">
              <h2>🍲 {r.nombre}</h2>
              {recetas.length > 1 && (
                <button className="enlace peligro" onClick={() => alCambiar(recetas.filter((x) => x.clave !== r.clave))}>
                  No importar
                </button>
              )}
            </div>
            <p className="sub">
              {[r.raciones ? `${formatoNumero(r.raciones)} raciones` : 'sin raciones', r.pesoFinalG ? `peso final ${formatoNumero(r.pesoFinalG)} g` : 'sin peso final (se usa la suma en crudo)', r.pasos ? 'con pasos' : ''].filter(Boolean).join(' · ')}
            </p>
            {r.repetida && <p className="aviso">Ya tienes una receta con este nombre: se creará otra.</p>}
            {r.ingredientes.map((p) => (
              <FilaPropuesta
                key={p.clave}
                p={p}
                motivo={motivoDe(p)}
                alCambiar={(c) => cambiarReceta(r.clave, (x) => ({ ...x, ingredientes: x.ingredientes.map((i) => (i.clave === p.clave ? { ...i, ...c, estado: c.alimento !== undefined && c.alimento !== i.alimento ? 'conocido' : i.estado } : i)) }))}
                alQuitar={() => cambiarReceta(r.clave, (x) => ({ ...x, ingredientes: x.ingredientes.filter((i) => i.clave !== p.clave) }))}
              />
            ))}
            {hayNutrientes && (
              <div className="tarjeta">
                <div className="fila">
                  <span>Total ({formatoNumero(pesoBase(d))} g)</span>
                  <span>{macros(totales(d))}</span>
                </div>
                {racion && (
                  <div className="fila">
                    <span>Por ración ({formatoNumero(racion)} g)</span>
                    <span>{macros(escalar(totales(d), 100 / d.raciones!))}</span>
                  </div>
                )}
                <div className="fila">
                  <span>Por 100 g</span>
                  <span>{macros(por100g(d))}</span>
                </div>
              </div>
            )}
            {problemas.map((x) => (
              <p key={x} className="aviso">
                {x}
              </p>
            ))}
          </section>
        )
      })}
      <button
        className="boton"
        disabled={recetas.length === 0 || bloqueadas > 0}
        onClick={async () => {
          const ids = await importarRecetas(recetas)
          avisar(`${ids.length === 1 ? '1 receta importada' : `${ids.length} recetas importadas`}: las tienes en Plan y en ＋`, () => deshacerRecetas(ids))
          alHecho()
        }}
      >
        {bloqueadas > 0 ? `Completa ${bloqueadas === 1 ? 'la receta marcada' : `las ${bloqueadas} recetas marcadas`}` : recetas.length === 1 ? 'Importar receta' : `Importar ${recetas.length} recetas`}
      </button>
    </>
  )
}

// ── Objetivos ──────────────────────────────────────────────────────────────

function VistaObjetivos({ nombre, p, actual, alHecho }: { nombre?: string; p: ObjetivosPreparados; actual?: { kcal: number; proteina: number; grasa: number; carbohidratos: number; fibra: number }; alHecho: () => void }) {
  const { avisar } = useAvisos()
  const [conReparto, setConReparto] = useState(true)
  const v = p.valores
  const filas: [string, keyof NonNullable<typeof v>, string][] = [
    ['Energía', 'kcal', 'kcal'],
    ['Proteína', 'proteina', 'g'],
    ['Carbohidratos', 'carbohidratos', 'g'],
    ['Grasas', 'grasa', 'g'],
    ['Fibra', 'fibra', 'g'],
  ]
  return (
    <>
      <h2>Objetivos{nombre ? `: ${nombre}` : ''}</h2>
      {p.error && <p className="aviso">{p.error}</p>}
      {v && (
        <section className="tarjeta">
          <table className="tabla-comparar">
            <thead>
              <tr>
                <th />
                <th>Ahora</th>
                <th>Archivo</th>
              </tr>
            </thead>
            <tbody>
              {filas
                .filter(([, k]) => k !== 'fibra' || v.fibra !== undefined)
                .map(([t, k, u]) => (
                  <tr key={k}>
                    <th scope="row">{t}</th>
                    <td>{actual ? `${formatoNumero(actual[k] as number)} ${u}` : '—'}</td>
                    <td>
                      <strong>
                        {formatoNumero(v[k] as number)} {u}
                      </strong>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {p.reparto && (
            <Casilla marcada={conReparto} alCambiar={setConReparto}>
              Aplicar también el reparto: {p.reparto.map((c) => `${c.nombre} ${formatoNumero(c.porcentaje)} %`).join(' · ')}
            </Casilla>
          )}
        </section>
      )}
      {p.avisos.map((a) => (
        <p key={a} className="aviso">
          {a}
        </p>
      ))}
      <p className="pie">Se guarda como una nueva versión vigente desde hoy; las anteriores siguen en el historial (Perfil y objetivo). Si tu modo es «según entrenamiento», el entreno se sigue sumando encima.</p>
      <button
        className="boton"
        disabled={!v}
        onClick={async () => {
          const d = await aplicarObjetivos(p, conReparto)
          avisar(`Objetivo actualizado: ${formatoNumero(v!.kcal)} kcal`, () => deshacerObjetivos(d))
          alHecho()
        }}
      >
        Usar este objetivo desde hoy
      </button>
    </>
  )
}

// ── Alimentos ──────────────────────────────────────────────────────────────

// ── Lista de la compra ─────────────────────────────────────────────────────

function VistaLista({ nombre, elementos, alHecho }: { nombre?: string; elementos: ElementoListaMd[]; alHecho: () => void }) {
  const { avisar } = useAvisos()
  const [quitados, setQuitados] = useState<Set<number>>(new Set())
  const quedan = elementos.filter((_, i) => !quitados.has(i))
  const secciones = [...new Set(elementos.map((e) => e.seccion ?? 'Sin sección (la pone la app)'))]
  return (
    <>
      <h2>Lista: {nombre ?? 'sin nombre'}</h2>
      <p className="sub">Se añade a tu lista de la compra como elementos sueltos, junto a lo que sale de tu plan. Lo marcado con [x] entra como comprado.</p>
      {secciones.map((sec) => (
        <section key={sec} className="tarjeta">
          <h2>{sec}</h2>
          <ul className="lista-compra">
            {elementos.map((e, i) =>
              (e.seccion ?? 'Sin sección (la pone la app)') !== sec ? null : (
                <li key={i} className={quitados.has(i) ? 'hecho' : ''}>
                  <span>
                    {e.hecho ? '☑ ' : '☐ '}
                    {e.nombre}
                    {e.cantidad !== undefined ? ` · ${formatoNumero(e.cantidad)} ${e.unidad}` : e.nota ? ` · ${e.nota}` : ''}
                  </span>
                  <button
                    className="enlace"
                    aria-label={`${quitados.has(i) ? 'Volver a poner' : 'Quitar'} ${e.nombre}`}
                    onClick={() => setQuitados((q) => {
                      const n = new Set(q)
                      if (n.has(i)) n.delete(i)
                      else n.add(i)
                      return n
                    })}
                  >
                    {quitados.has(i) ? 'Volver a poner' : '✕'}
                  </button>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
      <button
        className="boton"
        disabled={!quedan.length}
        onClick={async () => {
          const r = await importarLista(quedan)
          avisar(`${r.anadidos} añadido${r.anadidos === 1 ? '' : 's'} a tu lista de la compra`, () => restaurarEstadoLista(r.anterior))
          alHecho()
        }}
      >
        Añadir {quedan.length} a la lista de la compra
      </button>
    </>
  )
}

function VistaAlimentos({ lista, alHecho }: { lista: DatosEtiqueta[]; alHecho: () => void }) {
  const { avisar } = useAvisos()
  const validos = lista.filter((a) => erroresAlimento(a).length === 0)
  return (
    <>
      <h2>{lista.length === 1 ? '1 alimento' : `${lista.length} alimentos`}</h2>
      {lista.map((a, i) => {
        const { nutrientes } = validarEtiqueta(a)
        const errores = erroresAlimento(a)
        return (
          <section key={i} className="tarjeta" aria-label={`Alimento: ${a.nombre}`}>
            <p>
              <strong>{a.nombre}</strong>
              {a.marca ? <span className="sub"> · {a.marca}</span> : null}
            </p>
            {nutrientes && (
              <p className="sub">
                Por 100 {a.base === '100ml' ? 'ml' : 'g'}: {macros(nutrientes)}
                {a.codigoBarras ? ` · código ${a.codigoBarras}` : ''}
              </p>
            )}
            {errores.length > 0 && <p className="aviso">No se creará: {errores.join('; ').toLowerCase()}.</p>}
          </section>
        )
      })}
      <button
        className="boton"
        disabled={validos.length === 0}
        onClick={async () => {
          const hechos = await importarAlimentos(lista)
          avisar(`${hechos.length === 1 ? '1 alimento creado' : `${hechos.length} alimentos creados`}: ya salen en el buscador`, () => deshacerAlimentos(hechos))
          alHecho()
        }}
      >
        {validos.length === 1 ? 'Crear 1 alimento' : `Crear ${validos.length} alimentos`}
      </button>
    </>
  )
}

// ── Planes (IMP-01) ────────────────────────────────────────────────────────

type Totales = { kcal: number; proteina: number; carbohidratos: number; grasa: number }
const textoTotales = (t: Totales) => `${formatoNumero(t.kcal)} kcal · P ${formatoNumero(t.proteina)} · C ${formatoNumero(t.carbohidratos)} · G ${formatoNumero(t.grasa)}`
const sumarTotales = (ts: Totales[]): Totales => ts.reduce((s, t) => ({ kcal: s.kcal + t.kcal, proteina: s.proteina + t.proteina, carbohidratos: s.carbohidratos + t.carbohidratos, grasa: s.grasa + t.grasa }), { kcal: 0, proteina: 0, carbohidratos: 0, grasa: 0 })
/** Diferencia relativa en kcal mayor del 10 %. */
const fuera10 = (a: number, b: number) => Math.max(a, b) > 20 && Math.abs(a - b) / Math.max(a, b) > 0.1

function VistaPlan({
  plan,
  hoy,
  objetivo,
  reparto,
  alCambiar,
  alHecho,
}: {
  plan: PlanPreparado
  hoy: string
  objetivo?: { kcal: number; proteina: number; grasa: number; carbohidratos: number }
  reparto: ComidaReparto[]
  alCambiar: (p: PlanPreparado) => void
  alHecho: () => void
}) {
  const { avisar } = useAvisos()
  const [inicio, setInicio] = useState(() => inicioPropuesto(plan, hoy))
  const [preguntar, setPreguntar] = useState<string[] | null>(null)
  const fechas = fechasPlan(plan.dias, inicio)
  const problemas = problemasPlan(plan)
  const numComidas = plan.dias.reduce((n, d) => n + d.comidas.length, 0)
  const numAlimentos = plan.dias.reduce((n, d) => n + d.comidas.reduce((m, c) => m + c.alimentos.length, 0), 0)

  const cambiarComida = (dk: string, ck: string, f: (c: ComidaPreparada) => ComidaPreparada) =>
    alCambiar({ ...plan, dias: plan.dias.map((d) => (d.clave === dk ? { ...d, comidas: d.comidas.map((c) => (c.clave === ck ? f(c) : c)) } : d)) })

  const importar = async (modo: 'anadir' | 'sustituir') => {
    setPreguntar(null)
    const r = await importarPlan(plan, inicio, modo)
    avisar(`Plan importado: ${r.dias === 1 ? '1 día' : `${r.dias} días`} (${r.nuevas.length} alimentos). Lo tienes en Plan y, en gris, en Hoy`, () => deshacerPlan(r))
    alHecho()
  }

  return (
    <>
      <h2>
        Plan{plan.nombre ? `: ${plan.nombre}` : ''}
      </h2>
      <p className="sub">
        {plan.dias.length === 1 ? '1 día' : `${plan.dias.length} días`} · {numComidas} comidas · {numAlimentos} alimentos. Se crean como comidas <strong>planificadas</strong>: no suman hasta que las marcas con ✓.
      </p>
      {planSinFecha(plan) && (
        <Campo etiqueta="Empieza el">
          <input className="campo" type="date" value={inicio} onChange={(e) => e.target.value && setInicio(e.target.value)} aria-label="Día de inicio del plan" />
        </Campo>
      )}
      <p className="pie">✅ seguro · ⚠️ falta la cantidad · ❌ sin alimento. Lo que cambies se recordará para el próximo archivo.</p>
      {plan.dias.map((d, i) => {
        const totalDia = sumarTotales(d.comidas.map((c) => kcalBase(c.alimentos)))
        return (
          <section key={d.clave} className="bloque-importado" aria-label={`Día: ${d.titulo}`}>
            <h2>
              {d.titulo}
              <span className="sub"> · {etiquetaFecha(fechas[i], hoy)}</span>
            </h2>
            <p className="sub">
              Con la base: {textoTotales(totalDia)}
              {d.valores?.kcal !== undefined && ` · archivo: ${formatoNumero(d.valores.kcal)} kcal`}
              {objetivo && ` · tu objetivo: ${formatoNumero(objetivo.kcal)} kcal`}
            </p>
            {objetivo && fuera10(totalDia.kcal, objetivo.kcal) && (
              <p className="aviso">
                Este día se sale de tu objetivo más de un 10 % ({totalDia.kcal > objetivo.kcal ? '+' : ''}
                {formatoNumero(totalDia.kcal - objetivo.kcal)} kcal).
              </p>
            )}
            {d.comidas.map((c) => {
              const t = kcalBase(c.alimentos)
              const pct = reparto.find((r) => r.id === c.comidaId)?.porcentaje
              const difArchivo = c.valores?.kcal !== undefined && fuera10(c.valores.kcal, t.kcal)
              return (
                <div key={c.clave} className="comida-importada">
                  <div className="comida-cabecera">
                    <h3>{c.nombreArchivo}</h3>
                    <select
                      className="campo campo-corto"
                      value={c.comidaId ?? ''}
                      aria-label={`Comida de destino para ${c.nombreArchivo} del ${d.titulo}`}
                      onChange={(e) => cambiarComida(d.clave, c.clave, (x) => ({ ...x, comidaId: e.target.value || undefined }))}
                    >
                      <option value="">Elige…</option>
                      {reparto.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!c.comidaId && <p className="aviso">«{c.nombreArchivo}» no es ninguna de tus comidas: elige a cuál va.</p>}
                  <p className="sub">
                    Con la base: {textoTotales(t)}
                    {c.valores?.kcal !== undefined && ` · archivo: ${formatoNumero(c.valores.kcal)} kcal`}
                    {objetivo && pct !== undefined && ` · objetivo: ${formatoNumero((objetivo.kcal * pct) / 100)} kcal`}
                  </p>
                  {difArchivo && <p className="aviso">⚠️ El archivo dice {formatoNumero(c.valores!.kcal!)} kcal y con la base salen {formatoNumero(t.kcal)} kcal (más de un 10 % de diferencia): revisa los alimentos.</p>}
                  {c.alimentos.map((p) => (
                    <FilaPropuesta
                      key={p.clave}
                      p={p}
                      motivo={motivoDe(p)}
                      alCambiar={(cambio) =>
                        cambiarComida(d.clave, c.clave, (x) => ({
                          ...x,
                          alimentos: x.alimentos.map((a) => (a.clave === p.clave ? { ...a, ...cambio, estado: cambio.alimento !== undefined && cambio.alimento !== a.alimento ? 'conocido' : a.estado } : a)),
                        }))
                      }
                      alQuitar={() => cambiarComida(d.clave, c.clave, (x) => ({ ...x, alimentos: x.alimentos.filter((a) => a.clave !== p.clave) }))}
                    />
                  ))}
                </div>
              )
            })}
          </section>
        )
      })}
      {problemas.map((x) => (
        <p key={x} className="aviso">
          {x}
        </p>
      ))}
      <button
        className="boton"
        disabled={problemas.length > 0}
        onClick={async () => {
          const ya = await fechasConPlan(fechas)
          if (ya.length) setPreguntar(ya)
          else await importar('anadir')
        }}
      >
        {problemas.length ? 'Completa lo marcado para importar' : `Importar plan (${plan.dias.length === 1 ? '1 día' : `${plan.dias.length} días`})`}
      </button>
      <HojaInferior abierta={preguntar !== null} titulo={preguntar ? `${preguntar.length === 1 ? 'Ese día ya tiene' : `${preguntar.length} de esos días ya tienen`} plan` : ''} alCerrar={() => setPreguntar(null)}>
        <p className="sub">{preguntar?.map((f) => etiquetaFecha(f, hoy)).join(', ')}. Lo que ya hayas comido no se toca.</p>
        <button className="boton" onClick={() => importar('sustituir')}>
          Sustituir su plan
        </button>
        <button className="boton boton-secundario" onClick={() => importar('anadir')}>
          Añadir al que tienen
        </button>
      </HojaInferior>
    </>
  )
}

// ── Acceso desde Plan ──────────────────────────────────────────────────────

export function TarjetaImportar({ alImportar }: { alImportar: () => void }) {
  const { avisar } = useAvisos()
  const recetas = useConsulta(() => listarRecetas(), [])
  return (
    <section className="tarjeta">
      <h2>Importar y exportar</h2>
      <button className="boton boton-secundario" onClick={alImportar}>
        📥 Importar .md (menú del chat, recetas, objetivos, alimentos, lista)
      </button>
      {recetas && recetas.length > 0 && (
        <button
          className="boton boton-secundario"
          onClick={async () => {
            const r = await compartirArchivo(exportarRecetasMd(recetas), 'mis-recetas.md', 'text/plain')
            if (r === 'descargado') avisar('Recetas exportadas a mis-recetas.md')
          }}
        >
          📤 Exportar mis recetas a .md
        </button>
      )}
    </section>
  )
}
