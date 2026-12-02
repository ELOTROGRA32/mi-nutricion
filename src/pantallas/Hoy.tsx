/** Pantalla «Hoy» (P-02, ALI-01, NUT-05, NUT-06) y calendario (P-03). */
import { useEffect, useMemo, useState } from 'react'
import { estadoPunto, resumirDia, type ComidaDelDia, type EntradaResumen, type EstadoPunto } from '../core/dia'
import { aISO, cuadriculaMes, deISO, etiquetaFecha, minutosDelDia, nombreDiaCorto, nombreMes, relacionConHoy, semanaDe, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { ObjetivoMacros } from '../core/objetivos'
import type { Perfil } from '../core/plan'
import { entradasDelDia, kcalPorDia, useConsulta } from '../db/diario'
import { historialObjetivos, leerReasignacion, leerReparto } from '../db/perfil'
import type { Objetivo } from '../db/db'
import { HojaInferior } from '../ui/componentes'
import { FilaEntrada, HojaEditarEntrada, useMarcarComido } from './EntradaDiario'
import { BarraSeleccion, HojaMenuComida, HojaMenuDia } from './AccionesDiario'
import { TarjetaPesoHoy } from './Peso'
import { TarjetaEntrenoHoy } from './Entreno'
import { AvisoRevision } from './Revision'
import { IndicadorRacha } from './Estadisticas'
import { useAjusteEntreno, type AjusteDia } from './ajusteEntreno'
import { leerPreferencias } from '../db/preferencias'

function useAhora() {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return ahora
}

/** Objetivo vigente en una fecha a partir del historial ya cargado (RN-14). */
function objetivoEn(historial: Objetivo[] | undefined, fecha: string): Objetivo | undefined {
  return historial?.find((o) => o.vigenteDesde <= fecha)
}

export default function Hoy({ perfil, alAbrirPerfil, alAnadir, alAbrirRevision }: { perfil: Perfil; alAbrirPerfil: () => void; alAnadir: (comidaId: string, fecha: string) => void; alAbrirRevision?: () => void }) {
  const ahora = useAhora()
  const hoy = aISO(ahora)
  const [fecha, setFecha] = useState(hoy)
  const [calendario, setCalendario] = useState(false)
  const [editando, setEditando] = useState<EntradaResumen | null>(null)
  const [menuComida, setMenuComida] = useState<string | null>(null)
  const [menuDia, setMenuDia] = useState(false)
  const [seleccion, setSeleccion] = useState<{ comidaId: string; ids: string[] } | null>(null)
  const alternar = (id: string) =>
    setSeleccion((s) => (s ? { ...s, ids: s.ids.includes(id) ? s.ids.filter((x) => x !== id) : [...s.ids, id] } : s))

  const historial = useConsulta(() => historialObjetivos(), [])
  const reparto = useConsulta(() => leerReparto(), [])
  const reasignacion = useConsulta(() => leerReasignacion(), [])
  const entradas = useConsulta(() => entradasDelDia(fecha), [fecha])
  const prefs = useConsulta(() => leerPreferencias(), [])
  useEffect(() => setSeleccion(null), [fecha])
  const semana = semanaDe(fecha)
  const puntos = useConsulta(() => kcalPorDia(semana[0], semana[6]), [semana[0]])

  const { ajustar } = useAjusteEntreno(semana[0], semana[6], perfil.modoEntreno)
  const objetivo = useMemo(() => ajustar(fecha, objetivoEn(historial, fecha)), [ajustar, historial, fecha])
  const resumen = useMemo(() => {
    if (!objetivo || !reparto || !reasignacion || !entradas) return undefined
    return resumirDia({
      entradas,
      objetivo,
      reparto,
      reasignacion,
      dia: relacionConHoy(fecha, hoy),
      minutosAhora: minutosDelDia(ahora),
    })
  }, [objetivo, reparto, reasignacion, entradas, fecha, hoy, ahora])


  return (
    <>
      <header className="hoy-cabecera">
        <div className="hoy-fila">
          <button className="hoy-fecha" onClick={() => setCalendario(true)} aria-label="Abrir calendario">
            {etiquetaFecha(fecha, hoy)} ▾
          </button>
          <div className="hoy-acciones">
            {fecha !== hoy && (
              <button className="enlace" onClick={() => setFecha(hoy)}>
                Ir a hoy
              </button>
            )}
            <button className="avatar" onClick={alAbrirPerfil} aria-label="Perfil y objetivo">
              👤
            </button>
          </div>
        </div>
        <div className="tira">
          <button className="tira-flecha" onClick={() => setFecha(sumarDias(fecha, -7))} aria-label="Semana anterior">
            ‹
          </button>
          {semana.map((d) => {
            const p = puntos?.[d]
            const est = estadoPunto(p?.kcal ?? 0, ajustar(d, objetivoEn(historial, d))?.kcal, p?.hay ?? false)
            return (
              <button key={d} className={`tira-dia ${d === fecha ? 'activa' : ''} ${d === hoy ? 'es-hoy' : ''}`} onClick={() => setFecha(d)}>
                <span className="tira-letra">{nombreDiaCorto(d)}</span>
                <span className="tira-num">{deISO(d).getDate()}</span>
                <Punto estado={est} />
              </button>
            )
          })}
          <button className="tira-flecha" onClick={() => setFecha(sumarDias(fecha, 7))} aria-label="Semana siguiente">
            ›
          </button>
        </div>
        {resumen && <ResumenCompacto r={resumen.consumido} o={resumen.objetivo} />}
      </header>

      {!resumen ? (
        <p className="sub">{historial && !objetivo ? 'No hay objetivo para este día (es anterior a tu primer objetivo).' : 'Cargando…'}</p>
      ) : (
        <>
          <section className="tarjeta resumen-dia">
            <button className="menu-puntos" onClick={() => setMenuDia(true)} aria-label="Opciones del día">
              ⋯
            </button>
            <div className="resumen-kcal">
              <div>
                <div className="grande">{formatoNumero(resumen.consumido.kcal)}</div>
                <div className="sub">de {formatoNumero(resumen.objetivo.kcal)} kcal</div>
              </div>
              <div className={`restante estado-${resumen.estado}`}>
                {resumen.restante.kcal >= 0 ? (
                  <>
                    <strong>{formatoNumero(resumen.restante.kcal)}</strong>
                    <span>te quedan</span>
                  </>
                ) : (
                  <>
                    <strong>+{formatoNumero(-resumen.restante.kcal)}</strong>
                    <span>sobre el objetivo</span>
                  </>
                )}
              </div>
            </div>
            {objetivo && objetivo.extra > 0 && <p className="sub nota-entreno">Incluye +{formatoNumero(objetivo.extra)} kcal por tu entreno</p>}
            {fecha === hoy && <IndicadorRacha hoy={hoy} />}
            <BarraKcal consumidas={resumen.consumido.kcal} objetivo={resumen.objetivo.kcal} estado={resumen.estado} />
            <div className="macros-barras">
              <BarraMacro nombre="Proteínas" c={resumen.consumido.proteina} o={resumen.objetivo.proteina} />
              <BarraMacro nombre="Carbohidratos" c={resumen.consumido.carbohidratos} o={resumen.objetivo.carbohidratos} />
              <BarraMacro nombre="Grasas" c={resumen.consumido.grasa} o={resumen.objetivo.grasa} />
              {prefs?.verFibra && <BarraMacro nombre="Fibra" c={resumen.consumido.fibra} o={objetivo?.fibra ?? 0} />}
            </div>
            {prefs?.verNetos && (
              <p className="pie">
                Carbohidratos netos (sin la fibra): {formatoNumero(Math.max(0, resumen.consumido.carbohidratos - resumen.consumido.fibra))} g · tu objetivo sigue en totales
              </p>
            )}
          </section>

          {resumen.comidas.map((c) => (
            <TarjetaComida
              key={c.id}
              c={c}
              alAnadir={() => alAnadir(c.id, fecha)}
              alEditar={setEditando}
              alMenu={() => setMenuComida(c.id)}
              seleccion={seleccion}
              alAlternar={alternar}
              alEmpezarSeleccion={(id) => setSeleccion({ comidaId: c.id, ids: [id] })}
            />
          ))}
          {fecha <= hoy && <TarjetaEntrenoHoy fecha={fecha} modo={perfil.modoEntreno} />}
          {fecha <= hoy && <TarjetaPesoHoy fecha={fecha} hoy={hoy} />}
          {fecha === hoy && alAbrirRevision && <AvisoRevision hoy={hoy} alAbrir={alAbrirRevision} />}
        </>
      )}

      {reparto && <HojaEditarEntrada e={editando} reparto={reparto} alCerrar={() => setEditando(null)} />}
      {reparto && resumen && (
        <HojaMenuComida
          comida={(() => {
            const c = resumen.comidas.find((x) => x.id === menuComida)
            return c ? { id: c.id, nombre: c.nombre, numEntradas: c.entradas.filter((e) => e.estado === 'comida').length, numPlanificadas: c.numPlanificadas } : null
          })()}
          fecha={fecha}
          hoy={hoy}
          reparto={reparto}
          alCerrar={() => setMenuComida(null)}
          alSeleccionar={(comidaId) => setSeleccion({ comidaId, ids: [] })}
        />
      )}
      {resumen && (
        <HojaMenuDia
          abierta={menuDia}
          fecha={fecha}
          hoy={hoy}
          numEntradas={resumen.comidas.reduce((n, c) => n + c.entradas.filter((e) => e.estado === 'comida').length, 0)}
          alCerrar={() => setMenuDia(false)}
        />
      )}
      {seleccion && reparto && (
        <BarraSeleccion ids={seleccion.ids} fecha={fecha} hoy={hoy} reparto={reparto} comidaInicial={seleccion.comidaId} alTerminar={() => setSeleccion(null)} />
      )}

      <Calendario
        abierto={calendario}
        fecha={fecha}
        hoy={hoy}
        historial={historial}
        modo={perfil.modoEntreno}
        alElegir={(d) => {
          setFecha(d)
          setCalendario(false)
        }}
        alCerrar={() => setCalendario(false)}
      />
    </>
  )
}

function Punto({ estado }: { estado: EstadoPunto }) {
  return <span className={`punto punto-${estado}`} aria-label={estado === 'vacio' ? 'sin registros' : estado === 'en_objetivo' ? 'en objetivo' : 'registrado'} />
}

function ResumenCompacto({ r, o }: { r: ObjetivoMacros; o: ObjetivoMacros }) {
  return (
    <div className="resumen-compacto">
      <span>
        <strong>{formatoNumero(r.kcal)}</strong>/{formatoNumero(o.kcal)} kcal
      </span>
      <span>P {formatoNumero(r.proteina)}/{formatoNumero(o.proteina)}</span>
      <span>C {formatoNumero(r.carbohidratos)}/{formatoNumero(o.carbohidratos)}</span>
      <span>G {formatoNumero(r.grasa)}/{formatoNumero(o.grasa)}</span>
    </div>
  )
}

function BarraKcal({ consumidas, objetivo, estado }: { consumidas: number; objetivo: number; estado: string }) {
  const max = objetivo * 1.25
  const pct = Math.min(100, (consumidas / max) * 100)
  return (
    <div className="barra-kcal" role="img" aria-label={`${Math.round(consumidas)} de ${Math.round(objetivo)} kcal`}>
      <div className={`barra-kcal-relleno estado-${estado}`} style={{ width: `${pct}%` }} />
      <div className="barra-kcal-banda" style={{ left: `${(0.9 / 1.25) * 100}%`, width: `${(0.2 / 1.25) * 100}%` }} title="Rango ±10 %" />
    </div>
  )
}

function BarraMacro({ nombre, c, o }: { nombre: string; c: number; o: number }) {
  const pct = o > 0 ? Math.min(100, (c / o) * 100) : 0
  return (
    <div className="barra-macro">
      <div className="barra-macro-texto">
        <span>{nombre}</span>
        <span className="sub">
          {formatoNumero(c)}/{formatoNumero(o)} g
        </span>
      </div>
      <div className="barra-macro-fondo">
        <div className="barra-macro-relleno" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function TarjetaComida({
  c,
  alAnadir,
  alEditar,
  alMenu,
  seleccion,
  alAlternar,
  alEmpezarSeleccion,
}: {
  c: ComidaDelDia
  alAnadir: () => void
  alEditar: (e: EntradaResumen) => void
  alMenu: () => void
  seleccion: { comidaId: string; ids: string[] } | null
  alAlternar: (id: string) => void
  alEmpezarSeleccion: (id: string) => void
}) {
  const seleccionando = seleccion !== null
  const marcar = useMarcarComido()
  const planificadas = c.entradas.filter((e) => e.estado === 'planificada')
  return (
    <section className={`tarjeta comida ${c.terminada ? 'terminada' : ''}`}>
      <div className="comida-cabecera">
        <div>
          <h2>{c.nombre}</h2>
          <div className="sub">
            {formatoNumero(c.consumido.kcal)} / {formatoNumero(c.objetivo.kcal)} kcal · P {formatoNumero(c.consumido.proteina)} · C{' '}
            {formatoNumero(c.consumido.carbohidratos)} · G {formatoNumero(c.consumido.grasa)}
          </div>
          {c.ajustada && (
            <div className="comida-ajuste">
              Objetivo ajustado {c.objetivo.kcal > c.objetivoOriginal.kcal ? '↑' : '↓'} (era {formatoNumero(c.objetivoOriginal.kcal)} kcal)
            </div>
          )}
          {c.terminada && <div className="comida-ajuste">Terminada{c.entradas.length === 0 ? ' · sin registros' : ''}</div>}
          {c.numPlanificadas > 0 && <div className="comida-ajuste">Planificado: {formatoNumero(c.planificado.kcal)} kcal sin marcar</div>}
        </div>
        <div className="comida-botones">
          <button className="menu-puntos-comida" onClick={alMenu} aria-label={`Opciones de ${c.nombre}`}>
            ⋯
          </button>
          <button className="comida-anadir" onClick={alAnadir} aria-label={`Añadir a ${c.nombre}`}>
            ＋
          </button>
        </div>
      </div>
      {c.entradas.map((e) => (
        <FilaEntrada
          key={e.id}
          e={e}
          seleccionando={seleccionando}
          seleccionada={seleccion?.ids.includes(e.id) ?? false}
          alTocar={() => (seleccionando ? alAlternar(e.id) : alEditar(e))}
          alMantener={() => alEmpezarSeleccion(e.id)}
          alMarcar={() => marcar([e.id], `Comido: ${e.nombre}`)}
        />
      ))}
      {planificadas.length > 1 && !seleccionando && (
        <button className="boton boton-secundario" onClick={() => marcar(planificadas.map((e) => e.id), `${c.nombre}: ${planificadas.length} alimentos marcados como comidos`)}>
          ✓ Todo lo planificado, comido
        </button>
      )}
    </section>
  )
}

function Calendario({
  abierto,
  fecha,
  hoy,
  historial,
  modo,
  alElegir,
  alCerrar,
}: {
  abierto: boolean
  fecha: string
  hoy: string
  historial: Objetivo[] | undefined
  modo: Perfil['modoEntreno']
  alElegir: (d: string) => void
  alCerrar: () => void
}) {
  const f = deISO(fecha)
  const [mes, setMes] = useState({ anio: f.getFullYear(), mes0: f.getMonth() })
  useEffect(() => {
    if (abierto) setMes({ anio: f.getFullYear(), mes0: f.getMonth() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto])
  const celdas = cuadriculaMes(mes.anio, mes.mes0)
  const dias = celdas.filter(Boolean) as string[]
  const datos = useConsulta(() => kcalPorDia(dias[0], dias[dias.length - 1]), [mes.anio, mes.mes0])
  const { ajustar }: { ajustar: AjusteDia } = useAjusteEntreno(dias[0], dias[dias.length - 1], modo)
  const cambiar = (n: number) => {
    const d = new Date(mes.anio, mes.mes0 + n, 1)
    setMes({ anio: d.getFullYear(), mes0: d.getMonth() })
  }
  return (
    <HojaInferior abierta={abierto} titulo="Calendario" alCerrar={alCerrar}>
      <div className="cal-cabecera">
        <button className="enlace" onClick={() => cambiar(-1)} aria-label="Mes anterior">
          ‹
        </button>
        <strong>
          {nombreMes(mes.mes0)} {mes.anio}
        </strong>
        <button className="enlace" onClick={() => cambiar(1)} aria-label="Mes siguiente">
          ›
        </button>
      </div>
      <div className="cal-grid">
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l) => (
          <span key={l} className="cal-letra">
            {l}
          </span>
        ))}
        {celdas.map((d, i) =>
          d ? (
            <button key={d} className={`cal-dia ${d === fecha ? 'activa' : ''} ${d === hoy ? 'es-hoy' : ''}`} onClick={() => alElegir(d)}>
              {deISO(d).getDate()}
              <Punto estado={estadoPunto(datos?.[d]?.kcal ?? 0, ajustar(d, objetivoEn(historial, d))?.kcal, datos?.[d]?.hay ?? false)} />
            </button>
          ) : (
            <span key={`h${i}`} />
          ),
        )}
      </div>
      <p className="pie">
        <Punto estado="vacio" /> sin registros · <Punto estado="registrado" /> registrado · <Punto estado="en_objetivo" /> en objetivo (±10 %)
      </p>
    </HojaInferior>
  )
}
