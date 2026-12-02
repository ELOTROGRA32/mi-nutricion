/**
 * Añadir (P-04), ficha de alimento (P-05), escáner (P-06) y crear alimento (P-11):
 * buscar o escanear, elegir los gramos y añadir en serie (ALI-02, ALI-03, ALI-04, ALI-05).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { macrosEntrada } from '../core/dia'
import { etiquetaFecha } from '../core/fechas'
import { carbohidratosNetos, carbohidratosTotales, formatoNumero, redondearGramos } from '../core/nutricion'
import type { ComidaReparto } from '../core/objetivos'
import { esLiquido, referenciasPara } from '../core/referencias'
import { buscarAlimentos, cargarBaseAlimentos } from '../db/alimentos'
import type { Alimento } from '../db/db'
import { anadirEntrada, calcularCantidad, cantidadHabitual, eliminarEntrada } from '../db/diario'
import CrearAlimento from './CrearAlimento'
import Escaner from './Escaner'
import { HojaRegistroRapido } from './AccionesDiario'
import PanelHabitual from './Habitual'
import RegistroTexto from './RegistroTexto'
import { BloqueReceta, EditorReceta, ListaRecetas } from './Recetas'
import { PanelLotes } from './Lotes'
import { db } from '../db/db'
import { alternarFavorito, esFavorito } from '../db/habitual'
import { useAvisos } from '../ui/componentes'
import { aNumero, Segmentado } from '../ui/formulario'

const FUENTE: Record<string, string> = { bedca: 'BEDCA', off: 'Open Food Facts', usda: 'USDA', propio: 'Propio', ia_estimado: 'Estimado', receta: 'Tu receta' }

export default function Anadir({
  comidaInicial,
  fecha,
  hoy,
  reparto,
  alCerrar,
  plan = false,
}: {
  comidaInicial: string
  fecha: string
  hoy: string
  reparto: ComidaReparto[]
  alCerrar: () => void
  /** Añadir al plan de ese día (comidas planificadas) en vez de al diario. */
  plan?: boolean
}) {
  const [comidaId, setComidaId] = useState(comidaInicial)
  const [q, setQ] = useState('')
  const [resultados, setResultados] = useState<Alimento[]>([])
  const [lista, setLista] = useState(false)
  const [ficha, setFicha] = useState<Alimento>()
  const [modo, setModo] = useState<'buscar' | 'escanear' | 'texto' | 'recetas' | 'nuevaReceta'>('buscar')
  const [crear, setCrear] = useState<{ codigo?: string; nombre?: string } | null>(null)
  const [rapido, setRapido] = useState(false)
  const [anadidos, setAnadidos] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => {
    cargarBaseAlimentos().then(() => setLista(true))
    entrada.current?.focus()
  }, [])

  useEffect(() => {
    if (!lista) return
    let vigente = true
    buscarAlimentos(q, 30).then((r) => vigente && setResultados(r.map((x) => x.item)))
    return () => {
      vigente = false
    }
  }, [q, lista])

  if (crear) {
    return (
      <CrearAlimento
        codigoBarras={crear.codigo}
        nombreInicial={crear.nombre}
        alCancelar={() => setCrear(null)}
        alGuardar={(a) => {
          setCrear(null)
          setFicha(a)
        }}
      />
    )
  }

  if (ficha) {
    return (
      <FichaAlimento
        alimento={ficha}
        comidaId={comidaId}
        reparto={reparto}
        fecha={fecha}
        hoy={hoy}
        plan={plan}
        alCambiarComida={setComidaId}
        alVolver={() => setFicha(undefined)}
        alAnadido={() => {
          setFicha(undefined)
          setAnadidos((n) => n + 1)
        }}
      />
    )
  }

  if (modo === 'texto') {
    return (
      <RegistroTexto
        comidaInicial={comidaId}
        fecha={fecha}
        hoy={hoy}
        reparto={reparto}
        alCerrar={() => setModo('buscar')}
        alAnadido={(n) => setAnadidos((x) => x + n)}
      />
    )
  }

  const abrirReceta = async (alimentoId: string) => {
    const a = await db.alimentos.get(alimentoId)
    if (a) {
      setModo('buscar')
      setFicha(a)
    }
  }

  if (modo === 'nuevaReceta') {
    return <EditorReceta alCerrar={() => setModo('recetas')} alGuardado={(r) => abrirReceta(r.alimentoId)} />
  }

  if (modo === 'recetas') {
    return (
      <main className="pantalla">
        <header className="pasos-cabecera">
          <button className="enlace" onClick={() => setModo('buscar')}>
            ‹ Buscar
          </button>
          <span className="sub">{reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId} · {etiquetaFecha(fecha, hoy)}</span>
        </header>
        <ListaRecetas titulo="Añadir una receta" alAbrir={(r) => abrirReceta(r.alimentoId)} alNueva={() => setModo('nuevaReceta')} />
      </main>
    )
  }

  if (modo === 'escanear') {
    return (
      <Escaner
        anadidos={anadidos}
        alEncontrar={setFicha}
        alNoEncontrar={(codigo) => setCrear({ codigo })}
        alCerrar={() => setModo('buscar')}
      />
    )
  }

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCerrar}>
          ‹ {anadidos > 0 ? 'Hecho' : 'Cerrar'}
        </button>
        <span className="sub">{plan ? `Plan · ${etiquetaFecha(fecha, hoy)}` : etiquetaFecha(fecha, hoy)}</span>
      </header>
      <Segmentado opciones={reparto.map((c) => ({ id: c.id, texto: c.nombre }))} valor={comidaId} alCambiar={setComidaId} />
      <input
        ref={entrada}
        className="campo buscador"
        type="search"
        placeholder={lista ? 'Buscar alimento…' : 'Cargando la base de alimentos…'}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        disabled={!lista}
        enterKeyHint="search"
      />
      <div className="acciones-anadir">
        {!plan && (
          <button className="chip" onClick={() => setModo('texto')}>
            🎙 Dictar o escribir
          </button>
        )}
        <button className="chip" onClick={() => setModo('escanear')}>
          📷 Escanear código
        </button>
        <button className="chip" onClick={() => setCrear({ nombre: q || undefined })}>
          ＋ Crear alimento
        </button>
        <button className="chip" onClick={() => setRapido(true)}>
          ✎ Registro rápido
        </button>
        <button className="chip" onClick={() => setModo('recetas')}>
          🍲 Recetas
        </button>
      </div>
      <HojaRegistroRapido
        abierta={rapido}
        destino={{ fecha, comidaId, plan }}
        nombreComida={reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId}
        alCerrar={() => {
          setRapido(false)
        }}
      />
      {anadidos > 0 && <p className="pie">{anadidos} añadido{anadidos > 1 ? 's' : ''} en esta sesión</p>}
      {q && lista && resultados.length === 0 && (
        <section className="tarjeta">
          <p className="sub">No encuentro «{q}». Puedes crearlo con los datos de su etiqueta y quedará guardado.</p>
          <button className="boton" onClick={() => setCrear({ nombre: q })}>
            Crear «{q}»
          </button>
        </section>
      )}
      {!q.trim() && lista && !plan && (
        <PanelLotes destino={{ fecha, comidaId, plan }} nombreComida={reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId} hoy={hoy} alAnadido={() => setAnadidos((n) => n + 1)} />
      )}
      {!q.trim() && lista && (
        <PanelHabitual
          destino={{ fecha, comidaId, plan }}
          nombreComida={reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId}
          hoy={hoy}
          alAbrir={setFicha}
          alAnadido={() => setAnadidos((n) => n + 1)}
        />
      )}
      <div className="resultados">
        {q.trim() !== '' && resultados.map((a) => (
          <button
            key={a.id}
            className="resultado"
            onClick={() => setFicha(a)}
            aria-label={`${a.nombre}${a.marca ? `, ${a.marca}` : ""}, ${Math.round(a.nutrientes.kcal)} kcal por 100 gramos`}
          >
            <span className="resultado-nombre">
              {a.nombre}
              {a.marca && <span className="sub"> · {a.marca}</span>}
            </span>
            <span className="resultado-datos">
              <strong>{formatoNumero(a.nutrientes.kcal)}</strong> kcal/100 g · {FUENTE[a.fuente] ?? a.fuente}
            </span>
          </button>
        ))}
      </div>
    </main>
  )
}

function FichaAlimento({
  alimento,
  comidaId,
  reparto,
  fecha,
  hoy,
  plan,
  alCambiarComida,
  alVolver,
  alAnadido,
}: {
  alimento: Alimento
  comidaId: string
  reparto: ComidaReparto[]
  fecha: string
  hoy: string
  plan: boolean
  alCambiarComida: (id: string) => void
  alVolver: () => void
  alAnadido: () => void
}) {
  const { avisar } = useAvisos()
  const liquido = alimento.base === '100ml' || esLiquido(alimento.nombre, alimento.grupo)
  const [unidad, setUnidad] = useState<'g' | 'ml'>(liquido ? 'ml' : 'g')
  const refs = referenciasPara(alimento.nombre)
  // Propuesta inmediata (referencia o 100); la cantidad habitual la sustituye al llegar,
  // pero solo si el usuario todavía no ha tocado la cantidad (evita mezclar "250" + "200").
  const [texto, setTextoInterno] = useState(() => String(refs[0]?.gramos ?? 100))
  const editado = useRef(false)
  const setTexto = (v: string) => {
    editado.current = true
    setTextoInterno(v)
  }

  useEffect(() => {
    let vigente = true
    cantidadHabitual(alimento.id, comidaId).then((h) => {
      if (vigente && h !== undefined && !editado.current) setTextoInterno(String(redondearGramos(h)).replace('.', ','))
    })
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alimento.id])

  const [favorito, setFavorito] = useState(false)
  useEffect(() => {
    esFavorito(alimento.id).then(setFavorito)
  }, [alimento.id])

  const cantidad = aNumero(texto)
  const valida = cantidad !== undefined && cantidad > 0 && cantidad <= 5000
  const n = useMemo(() => calcularCantidad(alimento, valida ? cantidad! : 0, unidad).nutrientes, [alimento, valida, cantidad, unidad])
  const m = macrosEntrada(n)
  const p100 = alimento.nutrientes
  const kcalMacros = p100.proteina * 4 + carbohidratosTotales(p100) * 4 + p100.grasa * 9 || 1
  const pct = {
    p: (p100.proteina * 4 * 100) / kcalMacros,
    c: (carbohidratosTotales(p100) * 4 * 100) / kcalMacros,
    g: (p100.grasa * 9 * 100) / kcalMacros,
  }

  const anadir = async () => {
    if (!valida) return
    const e = await anadirEntrada({ alimento, cantidad: cantidad!, unidad, comidaId, fecha, origen: plan ? 'plan' : 'busqueda', plan })
    const nombreComida = reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId
    avisar(
      `${plan ? 'Planificado en' : 'Añadido a'} ${nombreComida} · ${formatoNumero(m.kcal)} kcal · P ${formatoNumero(m.proteina)} · C ${formatoNumero(m.carbohidratos)} · G ${formatoNumero(m.grasa)}`,
      () => eliminarEntrada(e.id),
    )
    alAnadido()
  }

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alVolver}>
          ‹ Resultados
        </button>
        <span className="sub">{etiquetaFecha(fecha, hoy)}</span>
        <button
          className={`favorito ${favorito ? 'si' : ''}`}
          aria-pressed={favorito}
          aria-label={favorito ? 'Quitar de favoritos' : 'Añadir a favoritos'}
          onClick={async () => {
            const c = valida ? cantidad! : 100
            const marcado = await alternarFavorito(alimento, c, unidad)
            setFavorito(marcado)
            avisar(marcado ? `Favorito con ${formatoNumero(redondearGramos(c))} ${unidad}` : 'Quitado de favoritos')
          }}
        >
          {favorito ? '♥' : '♡'}
        </button>
      </header>

      <section className="tarjeta">
        <h2 className="ficha-nombre">{alimento.nombre}</h2>
        <p className="sub">
          {alimento.marca ? `${alimento.marca} · ` : ''}
          Fuente: {FUENTE[alimento.fuente] ?? alimento.fuente} · {alimento.completitud} nutrientes con dato
        </p>
        <div className="ficha-cantidad">
          <button className="paso" onClick={() => setTexto(String(Math.max(0, (cantidad ?? 0) - 10)))} aria-label="Restar 10">
            −10
          </button>
          <span className="campo-con-unidad">
            <input
              className="campo cantidad"
              inputMode="decimal"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              aria-label="Cantidad"
            />
            <span className="unidad">{unidad}</span>
          </span>
          <button className="paso" onClick={() => setTexto(String((cantidad ?? 0) + 10))} aria-label="Sumar 10">
            +10
          </button>
        </div>
        {liquido && (
          <Segmentado
            opciones={[
              { id: 'ml', texto: 'ml' },
              { id: 'g', texto: 'g' },
            ]}
            valor={unidad}
            alCambiar={setUnidad}
          />
        )}
        {alimento.fuente === 'receta' && (
          <BloqueReceta
            alimento={alimento}
            fecha={fecha}
            comidaId={comidaId}
            nombreComida={reparto.find((c) => c.id === comidaId)?.nombre ?? comidaId}
            alUsar={(g) => setTexto(String(g))}
          />
        )}
        {refs.length > 0 && (
          <div className="referencias">
            {refs.map((r) => (
              <button key={r.etiqueta} className="chip" onClick={() => setTexto(String(r.gramos))}>
                {r.etiqueta} ≈ {r.gramos} {unidad}
              </button>
            ))}
          </div>
        )}
        {!valida && texto !== '' && <p className="campo-error">Cantidad entre 0 y 5000</p>}
      </section>

      <section className="tarjeta">
        <div className="ficha-valores">
          <div>
            <strong>{formatoNumero(m.kcal)}</strong>
            <span>kcal</span>
          </div>
          <div>
            <strong>{formatoNumero(m.proteina, 1)}</strong>
            <span>proteínas</span>
          </div>
          <div>
            <strong>{formatoNumero(m.carbohidratos, 1)}</strong>
            <span>carbohidratos</span>
          </div>
          <div>
            <strong>{formatoNumero(m.grasa, 1)}</strong>
            <span>grasas</span>
          </div>
        </div>
        <div className="barra-reparto" aria-label="Reparto de las kcal">
          <span style={{ width: `${pct.p}%`, background: '#7cb7ff' }} />
          <span style={{ width: `${pct.c}%`, background: 'var(--acento)' }} />
          <span style={{ width: `${pct.g}%`, background: '#ff9f6b' }} />
        </div>
        <p className="pie">
          P {formatoNumero(pct.p)} % · C {formatoNumero(pct.c)} % · G {formatoNumero(pct.g)} % de las kcal · por {alimento.base === '100ml' ? '100 ml' : '100 g'}: {formatoNumero(p100.kcal)} kcal
        </p>
        <details className="detalles">
          <summary>Más nutrientes (por la cantidad elegida)</summary>
          <FilaN nombre="Fibra" v={n.fibra} u="g" />
          <FilaN nombre="Carbohidratos netos (sin fibra)" v={carbohidratosNetos(n)} u="g" />
          <FilaN nombre="Azúcares" v={n.azucares} u="g" />
          <FilaN nombre="Grasas saturadas" v={n.saturadas} u="g" />
          <FilaN nombre="Sal" v={n.sal} u="g" />
          {n.micros &&
            Object.entries(n.micros).map(([k, v]) => <FilaN key={k} nombre={NOMBRES_MICRO[k] ?? k} v={v} u={UNIDAD_MICRO[k] ?? ''} />)}
          {alimento.fuente === 'bedca' && <p className="pie">Fuente: BEDCA (AESAN). Los nutrientes sin dato no se muestran.</p>}
          {alimento.fuente === 'off' && <p className="pie">© Open Food Facts contributors</p>}
        </details>
      </section>

      <section className="tarjeta">
        <Segmentado opciones={reparto.map((c) => ({ id: c.id, texto: c.nombre }))} valor={comidaId} alCambiar={alCambiarComida} />
        <button className="boton" disabled={!valida} onClick={anadir}>
          {plan ? 'Planificar' : 'Añadir'} {valida ? `${formatoNumero(redondearGramos(cantidad!), cantidad! < 10 ? 1 : 0)} ${unidad}` : ''} a {reparto.find((c) => c.id === comidaId)?.nombre}
        </button>
      </section>
    </main>
  )
}

function FilaN({ nombre, v, u }: { nombre: string; v: number | undefined; u: string }) {
  if (v === undefined) return null
  return (
    <div className="fila">
      <span>{nombre}</span>
      <span>
        {formatoNumero(v, v < 10 ? 1 : 0)} {u}
      </span>
    </div>
  )
}

const NOMBRES_MICRO: Record<string, string> = {
  agua: 'Agua',
  colesterol: 'Colesterol',
  monoinsaturadas: 'Grasas monoinsaturadas',
  poliinsaturadas: 'Grasas poliinsaturadas',
  calcio: 'Calcio',
  hierro: 'Hierro',
  potasio: 'Potasio',
  magnesio: 'Magnesio',
  zinc: 'Zinc',
  fosforo: 'Fósforo',
  yodo: 'Yodo',
  selenio: 'Selenio',
  vitaminaA: 'Vitamina A',
  vitaminaD: 'Vitamina D',
  vitaminaE: 'Vitamina E',
  vitaminaC: 'Vitamina C',
  vitaminaB6: 'Vitamina B6',
  vitaminaB12: 'Vitamina B12',
  folato: 'Folato',
  tiamina: 'Tiamina (B1)',
  riboflavina: 'Riboflavina (B2)',
  niacina: 'Niacina (B3)',
}
const UNIDAD_MICRO: Record<string, string> = {
  agua: 'g',
  monoinsaturadas: 'g',
  poliinsaturadas: 'g',
  colesterol: 'mg',
  calcio: 'mg',
  hierro: 'mg',
  potasio: 'mg',
  magnesio: 'mg',
  zinc: 'mg',
  fosforo: 'mg',
  yodo: 'µg',
  selenio: 'µg',
  vitaminaA: 'µg',
  vitaminaD: 'µg',
  vitaminaE: 'mg',
  vitaminaC: 'mg',
  vitaminaB6: 'mg',
  vitaminaB12: 'µg',
  folato: 'µg',
  tiamina: 'mg',
  riboflavina: 'mg',
  niacina: 'mg',
}
