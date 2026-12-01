/**
 * Recetas (fase 2, entrega 4): lista (P-12, pestaña Recetas), editor con nutrientes en vivo (P-13)
 * y bloque de la ficha con los gramos sugeridos y la ración (P-14, REC-02).
 */
import { useEffect, useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { escalar, formatoNumero, redondearGramos, type Nutrientes } from '../core/nutricion'
import { gramosSugeridos, pesoBase, pesoCrudo, pesoRacion, por100g, reescalar, totales, type Ingrediente } from '../core/recetas'
import { buscarAlimentos, cargarBaseAlimentos } from '../db/alimentos'
import type { Alimento, Receta } from '../db/db'
import { useConsulta } from '../db/diario'
import { cambiarCantidad, duplicarReceta, eliminarReceta, guardarReceta, ingredienteDe, listarRecetas, recetaDeAlimento, restaurarReceta, validarReceta } from '../db/recetas'
import { restanteComida } from '../db/restante'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { HojaCocinarLote } from './Lotes'
import { exportarRecetaMd } from '../core/importarMd'
import { compartirArchivo, nombreArchivo } from '../dispositivo/compartir'
import { aISO } from '../core/fechas'
import { aNumero, Campo, CampoNumero } from '../ui/formulario'

function LineaMacros({ n, titulo }: { n: Nutrientes; titulo: string }) {
  const m = macrosEntrada(n)
  return (
    <div className="fila">
      <span>{titulo}</span>
      <span>
        <strong>{formatoNumero(m.kcal)} kcal</strong> · P {formatoNumero(m.proteina)} · C {formatoNumero(m.carbohidratos)} · G {formatoNumero(m.grasa)}
      </span>
    </div>
  )
}

// ── Lista ──────────────────────────────────────────────────────────────────

export function ListaRecetas({ alAbrir, alNueva, titulo = 'Recetas' }: { alAbrir: (r: Receta) => void; alNueva: () => void; titulo?: string }) {
  const recetas = useConsulta(() => listarRecetas(), [])
  return (
    <section className="tarjeta">
      <div className="comida-cabecera">
        <h2>{titulo}</h2>
        <button className="chip" onClick={alNueva}>
          ＋ Nueva receta
        </button>
      </div>
      {recetas?.length === 0 && <p className="sub">Aún no tienes recetas. Crea una con sus ingredientes en gramos y la app calcula sus nutrientes.</p>}
      {recetas?.map((r) => {
        const p = por100g(r)
        const racion = pesoRacion(r)
        return (
          <button key={r.id} className="entrada fila-sesion" onClick={() => alAbrir(r)}>
            <span className="entrada-fila">
              <span className="entrada-nombre">🍲 {r.nombre}</span>
              <strong>{formatoNumero(p.kcal)} kcal/100 g</strong>
            </span>
            <span className="sub">
              {r.ingredientes.length} ingredientes
              {racion ? ` · ${r.raciones} raciones de ${formatoNumero(racion)} g (${formatoNumero((p.kcal * racion) / 100)} kcal)` : ''}
            </span>
          </button>
        )
      })}
    </section>
  )
}

// ── Editor ─────────────────────────────────────────────────────────────────

export function EditorReceta({ receta, alGuardado, alCerrar }: { receta?: Receta; alGuardado: (r: Receta) => void; alCerrar: () => void }) {
  const { avisar } = useAvisos()
  const [nombre, setNombre] = useState(receta?.nombre ?? '')
  const [ingredientes, setIngredientes] = useState<Ingrediente[]>(receta?.ingredientes ?? [])
  const [pesoFinal, setPesoFinal] = useState<number | undefined>(receta?.pesoFinalG)
  const [raciones, setRaciones] = useState<number | undefined>(receta?.raciones)
  const [pasos, setPasos] = useState(receta?.pasos ?? '')
  const [buscando, setBuscando] = useState(false)
  const [reescalando, setReescalando] = useState(false)
  const [clave, setClave] = useState(0)
  const [intentado, setIntentado] = useState(false)
  const [cocinando, setCocinando] = useState(false)

  const datos = { nombre, ingredientes, pesoFinalG: pesoFinal, raciones, pasos }
  const errores = validarReceta(datos)
  const hay = ingredientes.length > 0
  const racion = pesoRacion(datos)

  const guardar = async () => {
    setIntentado(true)
    if (Object.keys(errores).length) return
    const r = await guardarReceta(datos, receta?.id)
    avisar(receta ? 'Receta guardada' : `Receta creada: ${r.nombre}`)
    alGuardado(r)
  }

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCerrar}>
          ‹ Cancelar
        </button>
        <span className="sub">{receta ? 'Editar receta' : 'Nueva receta'}</span>
        <button className="enlace" onClick={guardar}>
          Guardar
        </button>
      </header>

      <section className="tarjeta">
        <Campo etiqueta="Nombre" error={intentado ? errores.nombre : undefined}>
          <input className="campo" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="p. ej. Lentejas con verduras" />
        </Campo>
      </section>

      <section className="tarjeta">
        <div className="comida-cabecera">
          <h2>Ingredientes</h2>
          <button className="chip" onClick={() => setBuscando(true)}>
            ＋ Añadir
          </button>
        </div>
        {intentado && errores.ingredientes && <p className="campo-error">{errores.ingredientes}</p>}
        {!hay && <p className="sub">Añade los ingredientes con su peso en crudo.</p>}
        {ingredientes.map((i, k) => (
          <FilaIngrediente
            key={`${clave}-${k}`}
            i={i}
            alCambiar={(c) => setIngredientes((l) => l.map((x, j) => (j === k ? cambiarCantidad(x, c) : x)))}
            alQuitar={() => {
              setIngredientes((l) => l.filter((_, j) => j !== k))
              setClave((n) => n + 1)
            }}
          />
        ))}
        {hay && <p className="pie">Total en crudo: {formatoNumero(pesoCrudo(datos))} g</p>}
      </section>

      <section className="tarjeta" key={`peso-${clave}`}>
        <CampoNumero
          etiqueta="Peso final cocinado (opcional)"
          unidad="g"
          valor={pesoFinal}
          alCambiar={setPesoFinal}
          error={intentado ? errores.pesoFinalG : undefined}
          ayuda="Pesa la olla llena y resta la olla vacía. Si no lo pones, se usa el peso en crudo."
        />
        <CampoNumero etiqueta="Raciones (opcional)" valor={raciones} alCambiar={setRaciones} error={intentado ? errores.raciones : undefined} />
        {raciones && raciones > 0 && hay && (
          <button className="enlace" onClick={() => setReescalando(true)}>
            Modificar raciones (reescala los ingredientes)
          </button>
        )}
      </section>

      {hay && (
        <section className="tarjeta">
          <h2>Nutrientes</h2>
          <LineaMacros titulo={`Total (${formatoNumero(pesoBase(datos))} g)`} n={totales(datos)} />
          <LineaMacros titulo="Por 100 g" n={por100g(datos)} />
          {racion && <LineaMacros titulo={`Por ración (${formatoNumero(racion)} g)`} n={escalar(por100g(datos), racion)} />}
        </section>
      )}

      <section className="tarjeta">
        <Campo etiqueta="Pasos (opcional)">
          <textarea className="campo texto" rows={4} value={pasos} onChange={(e) => setPasos(e.target.value)} />
        </Campo>
      </section>

      <button className="boton" onClick={guardar}>
        {receta ? 'Guardar cambios' : 'Crear receta'}
      </button>
      {receta && (
        <>
          <button className="boton boton-secundario" onClick={() => setCocinando(true)}>
            🍳 Cocinar un lote
          </button>
          <HojaCocinarLote receta={receta} hoy={aISO(new Date())} abierta={cocinando} alCerrar={() => setCocinando(false)} />
          <button className="boton boton-secundario" onClick={() => compartirArchivo(exportarRecetaMd(receta), nombreArchivo(receta.nombre, 'md'), 'text/plain')}>
            📤 Exportar a .md
          </button>
          <button
            className="boton boton-secundario"
            onClick={async () => {
              const c = await duplicarReceta(receta.id)
              avisar(`Duplicada: ${c.nombre}`)
              alGuardado(c)
            }}
          >
            Duplicar
          </button>
          <button
            className="boton boton-peligro"
            onClick={async () => {
              await eliminarReceta(receta.id)
              avisar('Receta eliminada (lo ya registrado se conserva)', () => restaurarReceta(receta.id))
              alCerrar()
            }}
          >
            Eliminar receta
          </button>
        </>
      )}

      <BuscarIngrediente
        abierta={buscando}
        alCerrar={() => setBuscando(false)}
        alElegir={(a, g) => {
          setIngredientes((l) => [...l, ingredienteDe(a, g)])
          setBuscando(false)
        }}
      />
      <HojaReescalar
        abierta={reescalando}
        actuales={raciones ?? 1}
        alCerrar={() => setReescalando(false)}
        alAplicar={(n) => {
          const r = reescalar({ ingredientes, pesoFinalG: pesoFinal, raciones }, n)
          setIngredientes(r.ingredientes)
          setPesoFinal(r.pesoFinalG ? Math.round(r.pesoFinalG) : undefined)
          setRaciones(n)
          setClave((k) => k + 1)
          setReescalando(false)
        }}
      />
    </main>
  )
}

function FilaIngrediente({ i, alCambiar, alQuitar }: { i: Ingrediente; alCambiar: (c: number) => void; alQuitar: () => void }) {
  const [texto, setTexto] = useState(String(redondearGramos(i.cantidad)).replace('.', ','))
  const v = aNumero(texto)
  return (
    <div className="fila-ingrediente">
      <div className="fila-ingrediente-nombre">
        <span>{i.nombre}</span>
        <span className="sub">{formatoNumero(i.nutrientes.kcal)} kcal</span>
      </div>
      <span className="campo-con-unidad">
        <input
          className="campo cantidad-pequena"
          inputMode="decimal"
          aria-label={`Cantidad de ${i.nombre}`}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            const n = aNumero(e.target.value)
            if (n !== undefined && n > 0 && n <= 20000) alCambiar(n)
          }}
        />
        <span className="unidad">{i.unidad}</span>
      </span>
      <button className="entrada-eliminar-x" onClick={alQuitar} aria-label={`Quitar ${i.nombre}`}>
        ✕
      </button>
      {v !== undefined && !(v > 0) && <span className="campo-error">Cantidad no válida</span>}
    </div>
  )
}

function BuscarIngrediente({ abierta, alCerrar, alElegir }: { abierta: boolean; alCerrar: () => void; alElegir: (a: Alimento, g: number) => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<Alimento[]>([])
  const [elegido, setElegido] = useState<Alimento>()
  const [gramos, setGramos] = useState<number | undefined>(100)
  useEffect(() => {
    if (!abierta) return
    let vigente = true
    cargarBaseAlimentos()
      .then(() => buscarAlimentos(q, 20))
      .then((r) => vigente && setRes(r.map((x) => x.item).filter((a) => a.fuente !== 'receta')))
    return () => {
      vigente = false
    }
  }, [q, abierta])
  const cerrar = () => {
    setElegido(undefined)
    setQ('')
    alCerrar()
  }
  return (
    <HojaInferior abierta={abierta} titulo={elegido ? elegido.nombre : 'Añadir ingrediente'} alCerrar={cerrar}>
      {elegido ? (
        <>
          <CampoNumero etiqueta="Cantidad en crudo" unidad={elegido.base === '100ml' ? 'ml' : 'g'} valor={gramos} alCambiar={setGramos} />
          {gramos !== undefined && gramos > 0 && <p className="sub">{formatoNumero((elegido.nutrientes.kcal * gramos) / 100)} kcal</p>}
          <button
            className="boton"
            disabled={!(gramos !== undefined && gramos > 0 && gramos <= 20000)}
            onClick={() => {
              alElegir(elegido, gramos!)
              setElegido(undefined)
              setQ('')
              setGramos(100)
            }}
          >
            Añadir a la receta
          </button>
          <button className="enlace" onClick={() => setElegido(undefined)}>
            ‹ Elegir otro
          </button>
        </>
      ) : (
        <>
          <input className="campo buscador" type="search" placeholder="Buscar ingrediente…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar ingrediente" />
          <div className="resultados">
            {q.trim() !== '' &&
              res.map((a) => (
                <button key={a.id} className="resultado" onClick={() => setElegido(a)}>
                  <span className="resultado-nombre">{a.nombre}</span>
                  <span className="resultado-datos">{formatoNumero(a.nutrientes.kcal)} kcal/100 g</span>
                </button>
              ))}
          </div>
        </>
      )}
    </HojaInferior>
  )
}

function HojaReescalar({ abierta, actuales, alCerrar, alAplicar }: { abierta: boolean; actuales: number; alCerrar: () => void; alAplicar: (n: number) => void }) {
  const [n, setN] = useState<number | undefined>()
  return (
    <HojaInferior abierta={abierta} titulo="Modificar raciones" alCerrar={alCerrar}>
      <p className="sub">Ahora son {formatoNumero(actuales, actuales % 1 ? 1 : 0)} raciones. Todos los ingredientes se multiplicarán en proporción.</p>
      <CampoNumero etiqueta="Nuevas raciones" valor={n} alCambiar={setN} />
      <button className="boton" disabled={!(n !== undefined && n > 0 && n <= 100)} onClick={() => alAplicar(n!)}>
        Aplicar{n && n > 0 ? ` (× ${formatoNumero(n / actuales, 2)})` : ''}
      </button>
    </HojaInferior>
  )
}

// ── Bloque en la ficha (REC-02) ────────────────────────────────────────────

/** En la ficha de una receta: ración y gramos sugeridos para lo que queda de la comida. */
export function BloqueReceta({ alimento, fecha, comidaId, nombreComida, alUsar }: { alimento: Alimento; fecha: string; comidaId: string; nombreComida: string; alUsar: (g: number) => void }) {
  const receta = useConsulta(() => recetaDeAlimento(alimento.id), [alimento.id])
  const restante = useConsulta(() => restanteComida(fecha, comidaId), [fecha, comidaId])
  if (!receta) return null
  const racion = pesoRacion(receta)
  const s = restante ? gramosSugeridos(alimento.nutrientes, restante, racion) : undefined
  return (
    <div className="referencias bloque-receta">
      {racion && (
        <button className="chip" onClick={() => alUsar(Math.round(racion))}>
          1 ración ≈ {formatoNumero(racion)} g
        </button>
      )}
      {s ? (
        <button className="chip chip-acento" onClick={() => alUsar(s.gramos)}>
          Encaja en {nombreComida}: {s.gramos} g ({Math.round(s.ajusteKcal * 100)} % de lo que te queda)
        </button>
      ) : (
        restante && <span className="sub">Ya no te quedan kcal en {nombreComida}.</span>
      )}
    </div>
  )
}
