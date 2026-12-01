/**
 * Importar .md (fase 2, entrega 6; P-07 Importar y P-08 Vista previa): recetas, objetivos y alimentos.
 * Archivo o texto pegado → lectura → emparejado con la base → vista previa → confirmar (con deshacer).
 */
import { useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { validarEtiqueta, type DatosEtiqueta } from '../core/etiqueta'
import { difiereMas10, exportarRecetasMd, instruccionesChat, leerMd } from '../core/importarMd'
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
import { propuestaValida } from '../db/registroTexto'
import { listarRecetas } from '../db/recetas'
import { useAvisos } from '../ui/componentes'
import { Casilla } from '../ui/formulario'
import { FilaPropuesta } from './RegistroTexto'

type Preparado =
  | { tipo: 'receta'; recetas: RecetaPreparada[] }
  | { tipo: 'objetivos'; nombre?: string; p: ObjetivosPreparados }
  | { tipo: 'alimentos'; lista: DatosEtiqueta[] }

const PLACEHOLDER = `---
tipo: receta
nombre: Lentejas con verduras
raciones: 4
---
## Ingredientes
- Lentejas (crudo): 300 g
- Zanahoria: 150 g`

const macros = (n: Nutrientes) => {
  const m = macrosEntrada(n)
  return `${formatoNumero(m.kcal)} kcal · P ${formatoNumero(m.proteina)} · C ${formatoNumero(m.carbohidratos)} · G ${formatoNumero(m.grasa)}`
}

export default function Importar({ alCerrar }: { alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string>()
  const [noEntendidas, setNoEntendidas] = useState<string[]>([])
  const [prep, setPrep] = useState<Preparado | null>(null)
  const [cargando, setCargando] = useState(false)
  const [instrucciones, setInstrucciones] = useState<string>()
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
      if (l.doc.tipo === 'receta') setPrep({ tipo: 'receta', recetas: await prepararRecetas(l.doc.recetas) })
      else if (l.doc.tipo === 'objetivos') setPrep({ tipo: 'objetivos', nombre: l.nombre, p: await prepararObjetivos(l.doc.objetivos) })
      else setPrep({ tipo: 'alimentos', lista: l.doc.alimentos })
    } finally {
      setCargando(false)
    }
  }

  const copiarInstrucciones = async () => {
    const t = instruccionesChat({ objetivo: datos?.objetivo, comidas: datos?.reparto ?? [] })
    try {
      await navigator.clipboard.writeText(t)
      avisar('Instrucciones copiadas: pégalas en el chat y escribe al final lo que quieres')
    } catch {
      setInstrucciones(t)
    }
  }

  if (prep) {
    return (
      <main className="pantalla">
        <header className="pasos-cabecera">
          <button className="enlace" onClick={() => setPrep(null)}>
            ‹ Volver al texto
          </button>
          <span className="sub">Vista previa</span>
        </header>
        {prep.tipo === 'receta' && <VistaRecetas recetas={prep.recetas} alCambiar={(recetas) => setPrep({ tipo: 'receta', recetas })} alHecho={alCerrar} />}
        {prep.tipo === 'objetivos' && <VistaObjetivos nombre={prep.nombre} p={prep.p} actual={datos?.objetivo} alHecho={alCerrar} />}
        {prep.tipo === 'alimentos' && <VistaAlimentos lista={prep.lista} alHecho={alCerrar} />}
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
      <p className="sub">Recetas, los objetivos de una dieta o alimentos con su etiqueta. Puedes generarlo con cualquier chat de IA, escribirlo a mano o pasar lo que te dé tu nutricionista.</p>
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
        <p className="sub">Copia las instrucciones, pégalas en el chat y escribe al final lo que quieres («una receta de lentejas para 4», «los objetivos de esta dieta: …»). Copia su respuesta y pégala aquí.</p>
        <button className="boton boton-secundario" onClick={copiarInstrucciones}>
          📋 Copiar instrucciones para tu chat
        </button>
        {instrucciones && (
          <>
            <p className="pie">No se ha podido copiar solo: selecciona el texto y cópialo.</p>
            <textarea className="texto" rows={8} readOnly value={instrucciones} aria-label="Instrucciones para tu chat" />
          </>
        )}
        <p className="pie">Las instrucciones incluyen tu objetivo y tus comidas, nada más (ni nombre ni fecha de nacimiento).</p>
      </section>
    </main>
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

// ── Acceso desde Plan ──────────────────────────────────────────────────────

export function TarjetaImportar({ alImportar }: { alImportar: () => void }) {
  const { avisar } = useAvisos()
  const recetas = useConsulta(() => listarRecetas(), [])
  return (
    <section className="tarjeta">
      <h2>Importar y exportar</h2>
      <button className="boton boton-secundario" onClick={alImportar}>
        📥 Importar .md (recetas, objetivos, alimentos)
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
