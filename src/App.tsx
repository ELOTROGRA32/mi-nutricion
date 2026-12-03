import { lazy, Suspense, useEffect, useState } from 'react'
import type { Perfil } from './core/plan'
import { cargarBaseAlimentos } from './db/alimentos'
import { db, pedirAlmacenamientoPersistente } from './db/db'
import { leerPerfil, leerReparto } from './db/perfil'
import { useConsulta } from './db/diario'
import { aISO, minutosDelDia } from './core/fechas'
import { comidaPorHora } from './core/reasignacion'
import Ajustes from './pantallas/Ajustes'
import Anadir from './pantallas/Anadir'
import Hoy from './pantallas/Hoy'
import MiObjetivo from './pantallas/MiObjetivo'
import Onboarding from './pantallas/Onboarding'
import Progreso from './pantallas/Progreso'
import PantallaEntreno from './pantallas/Entreno'
import { EditorReceta, ListaRecetas } from './pantallas/Recetas'
import { TarjetaLotes } from './pantallas/Lotes'
import Importar, { TarjetaImportar } from './pantallas/Importar'
import Compra, { TarjetaCompra } from './pantallas/Compra'
import PantallaRevision from './pantallas/Revision'
import PlanDia from './pantallas/Plan'
import type { Receta } from './db/db'
import { BarraInferior, ProveedorAvisos, type Seccion } from './ui/componentes'

const Pruebas = lazy(() => import('./pruebas/Pruebas'))

export default function App() {
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined)

  useEffect(() => {
    leerPerfil().then((p) => setPerfil(p ?? null))
    // La base de alimentos se carga en segundo plano al abrir la app (entrega 1).
    cargarBaseAlimentos().catch((e) => console.error('[base]', e))
    pedirAlmacenamientoPersistente()
  }, [])

  if (perfil === undefined)
    return (
      <main className="pantalla">
        <p className="sub">Cargando…</p>
      </main>
    )

  return <ProveedorAvisos>{perfil === null ? <Onboarding alTerminar={setPerfil} /> : <Principal perfil={perfil} alCambiarPerfil={setPerfil} />}</ProveedorAvisos>
}

type Vista = { tipo: 'seccion' } | { tipo: 'receta'; receta?: Receta } | { tipo: 'importar'; desdeCompra?: boolean } | { tipo: 'compra' } | { tipo: 'revision' } | { tipo: 'perfil' } | { tipo: 'ajustes' } | { tipo: 'estado' } | { tipo: 'pruebas' } | { tipo: 'anadir'; comidaId: string; fecha: string; plan?: boolean }

function Principal({ perfil, alCambiarPerfil }: { perfil: Perfil; alCambiarPerfil: (p: Perfil) => void }) {
  const [seccion, setSeccion] = useState<Seccion>('hoy')
  const [vista, setVista] = useState<Vista>({ tipo: 'seccion' })
  const [fechaPlan, setFechaPlan] = useState<string>()
  const volver = () => setVista({ tipo: 'seccion' })
  const reparto = useConsulta(() => leerReparto(), [])
  const anadirAhora = () => {
    const ahora = new Date()
    setVista({ tipo: 'anadir', comidaId: comidaPorHora(minutosDelDia(ahora)), fecha: aISO(ahora) })
  }

  if (vista.tipo === 'anadir' && reparto) {
    return <Anadir comidaInicial={vista.comidaId} fecha={vista.fecha} hoy={aISO(new Date())} reparto={reparto} alCerrar={volver} plan={vista.plan} />
  }

  if (vista.tipo === 'importar') return <Importar alCerrar={vista.desdeCompra ? () => setVista({ tipo: 'compra' }) : volver} alListaImportada={() => setVista({ tipo: 'compra' })} />
  if (vista.tipo === 'compra') return <Compra hoy={aISO(new Date())} alCerrar={volver} alImportar={() => setVista({ tipo: 'importar', desdeCompra: true })} />
  if (vista.tipo === 'revision') return <PantallaRevision hoy={aISO(new Date())} modo={perfil.modoEntreno} alCerrar={volver} />

  if (vista.tipo === 'receta') {
    return <EditorReceta key={vista.receta?.id ?? 'nueva'} receta={vista.receta} alCerrar={volver} alGuardado={volver} />
  }

  if (vista.tipo !== 'seccion' && vista.tipo !== 'anadir') {
    return (
      <main className="pantalla">
        <header className="pasos-cabecera">
          <button className="enlace" onClick={volver}>
            ‹ Volver
          </button>
          <span className="sub">{vista.tipo === 'perfil' ? 'Perfil y objetivo' : vista.tipo === 'ajustes' ? 'Comidas y copia de seguridad' : vista.tipo === 'estado' ? 'Estado del dispositivo' : 'Pruebas técnicas'}</span>
        </header>
        {vista.tipo === 'perfil' && <MiObjetivo perfil={perfil} alCambiarPerfil={alCambiarPerfil} />}
        {vista.tipo === 'ajustes' && <Ajustes alCambiarDatos={() => window.location.reload()} />}
        {vista.tipo === 'estado' && <Estado />}
        {vista.tipo === 'pruebas' && (
          <Suspense fallback={<p className="sub">Cargando…</p>}>
            <Pruebas />
          </Suspense>
        )}
      </main>
    )
  }

  return (
    <main className="pantalla con-barra">
      {seccion === 'hoy' && (
        <Hoy
          perfil={perfil}
          alAbrirPerfil={() => setVista({ tipo: 'perfil' })}
          alAnadir={(comidaId, fecha) => setVista({ tipo: 'anadir', comidaId, fecha })}
          alAbrirRevision={() => setVista({ tipo: 'revision' })}
        />
      )}
      {seccion === 'plan' && (
        <>
          <PlanDia perfil={perfil} hoy={aISO(new Date())} fecha={fechaPlan} alCambiarFecha={setFechaPlan} alAnadir={(comidaId, fecha) => setVista({ tipo: 'anadir', comidaId, fecha, plan: true })} />
          <TarjetaCompra hoy={aISO(new Date())} alAbrir={() => setVista({ tipo: 'compra' })} />
          <TarjetaLotes hoy={aISO(new Date())} />
          <ListaRecetas alAbrir={(r) => setVista({ tipo: 'receta', receta: r })} alNueva={() => setVista({ tipo: 'receta' })} />
          <TarjetaImportar alImportar={() => setVista({ tipo: 'importar' })} />
          <p className="pie">Para comer una receta: ＋ → busca su nombre o toca «🍲 Recetas». Para un lote: abre la receta → «Cocinar un lote».</p>
        </>
      )}
      {seccion === 'entreno' && <PantallaEntreno hoy={aISO(new Date())} modo={perfil.modoEntreno} alAbrirPerfil={() => setVista({ tipo: 'perfil' })} />}
      {seccion === 'progreso' && (
        <>
          <Progreso perfil={perfil} hoy={aISO(new Date())} alAbrirPerfil={() => setVista({ tipo: 'perfil' })} />
          <section className="tarjeta">
            <h2>Accesos</h2>
            <button className="boton boton-secundario" onClick={() => setVista({ tipo: 'revision' })}>
              Revisión semanal
            </button>
            <button className="boton boton-secundario" onClick={() => setVista({ tipo: 'perfil' })}>
              Perfil y objetivo
            </button>
            <button className="boton boton-secundario" onClick={() => setVista({ tipo: 'ajustes' })}>
              Comidas y copia de seguridad
            </button>
            <button className="boton boton-secundario" onClick={() => setVista({ tipo: 'estado' })}>
              Estado del dispositivo
            </button>
            <button className="boton boton-secundario" onClick={() => setVista({ tipo: 'pruebas' })}>
              Pruebas técnicas
            </button>
          </section>
        </>
      )}
      <p className="pie">Versión {__APP_VERSION__} · uso personal</p>
      <BarraInferior activa={seccion} alCambiar={setSeccion} alAnadir={anadirAhora} />
    </main>
  )
}

function useEstado() {
  const [instalada] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  )
  const [enLinea, setEnLinea] = useState(navigator.onLine)
  const [persistente, setPersistente] = useState<boolean | null | undefined>(undefined)
  const [alimentos, setAlimentos] = useState<string>('cargando…')

  useEffect(() => {
    const on = () => setEnLinea(true)
    const off = () => setEnLinea(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    pedirAlmacenamientoPersistente().then(setPersistente)
    cargarBaseAlimentos()
      .then(async () => setAlimentos(`✓ ${await db.alimentos.count()}`))
      .catch((e) => setAlimentos(`error: ${(e as Error).message}`))
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return { instalada, enLinea, persistente, alimentos }
}

function Comprobacion({ ok, si, no }: { ok: boolean | null | undefined; si: string; no: string }) {
  if (ok === undefined) return <span className="sub">comprobando…</span>
  return <span className={ok ? 'ok' : 'aviso'}>{ok ? `✓ ${si}` : `• ${no}`}</span>
}

function Estado() {
  const { instalada, enLinea, persistente, alimentos } = useEstado()
  return (
    <section className="tarjeta">
      <h2>Estado en este dispositivo</h2>
      <div className="fila">
        <span>Instalada en la pantalla de inicio</span>
        <Comprobacion ok={instalada} si="Sí" no="Aún no" />
      </div>
      <div className="fila">
        <span>Conexión</span>
        <span className={enLinea ? 'ok' : 'aviso'}>{enLinea ? '✓ En línea' : '✓ Sin conexión (funciona)'}</span>
      </div>
      <div className="fila">
        <span>Datos protegidos (persistentes)</span>
        <Comprobacion ok={persistente} si="Sí" no="No concedido" />
      </div>
      <div className="fila">
        <span>Base de alimentos en el móvil</span>
        <span className={alimentos.startsWith('✓') ? 'ok' : 'sub'}>{alimentos}</span>
      </div>
      <p className="pie">Versión {__APP_VERSION__}</p>
    </section>
  )
}
