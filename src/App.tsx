import { lazy, Suspense, useEffect, useState } from 'react'
import { cargarBaseAlimentos } from './db/alimentos'
import { db, pedirAlmacenamientoPersistente } from './db/db'
import { leerPerfil } from './db/perfil'
import type { Perfil } from './core/plan'
import MiObjetivo from './pantallas/MiObjetivo'
import Onboarding from './pantallas/Onboarding'
const Pruebas = lazy(() => import('./pruebas/Pruebas'))
import { ProveedorAvisos } from './ui/componentes'

/**
 * Fase 0: pantallas de comprobación técnica en el iPhone.
 * Se sustituirán por "Hoy" en la fase 1.
 */
export default function App() {
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined)
  const [pestana, setPestana] = useState<'objetivo' | 'estado' | 'pruebas'>('objetivo')

  useEffect(() => {
    leerPerfil().then((p) => setPerfil(p ?? null))
  }, [])

  if (perfil === undefined) return <main className="pantalla"><p className="sub">Cargando…</p></main>

  return (
    <ProveedorAvisos>
      {perfil === null ? (
        <Onboarding alTerminar={setPerfil} />
      ) : (
        <main className="pantalla">
          <header className="cabecera">
            <img src="./pwa-192x192.png" alt="" />
            <div>
              <h1>Mi Nutrición</h1>
              <p className="sub">Fase 1 · en construcción</p>
            </div>
          </header>
          <nav className="pestanas">
            <button className={pestana === 'objetivo' ? 'activa' : ''} onClick={() => setPestana('objetivo')}>
              Objetivo
            </button>
            <button className={pestana === 'estado' ? 'activa' : ''} onClick={() => setPestana('estado')}>
              Estado
            </button>
            <button className={pestana === 'pruebas' ? 'activa' : ''} onClick={() => setPestana('pruebas')}>
              Pruebas
            </button>
          </nav>
          {pestana === 'objetivo' && <MiObjetivo perfil={perfil} alCambiarPerfil={setPerfil} />}
          {pestana === 'estado' && <Estado />}
          {pestana === 'pruebas' && (
            <Suspense fallback={<p className="sub">Cargando pruebas…</p>}>
              <Pruebas />
            </Suspense>
          )}
          <p className="pie">Versión {__APP_VERSION__} · uso personal</p>
        </main>
      )}
    </ProveedorAvisos>
  )
}

function useEstado() {
  const [instalada] = useState(
    () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  )
  const [enLinea, setEnLinea] = useState(navigator.onLine)
  const [persistente, setPersistente] = useState<boolean | null | undefined>(undefined)
  const [aperturas, setAperturas] = useState<number | null>(null)
  const [alimentos, setAlimentos] = useState<string>('cargando…')

  useEffect(() => {
    const on = () => setEnLinea(true)
    const off = () => setEnLinea(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    pedirAlmacenamientoPersistente().then(setPersistente)
    cargarBaseAlimentos()
      .then(async (nuevos) => {
        const total = await db.alimentos.count()
        setAlimentos(nuevos > 0 ? `✓ ${total} (recién cargados)` : `✓ ${total}`)
      })
      .catch((e) => setAlimentos(`error: ${(e as Error).message}`))
    db.transaction('rw', db.ajustes, async () => {
      const actual = (await db.ajustes.get('aperturas'))?.valor as number | undefined
      const n = (actual ?? 0) + 1
      await db.ajustes.put({ clave: 'aperturas', valor: n })
      return n
    }).then(setAperturas)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  return { instalada, enLinea, persistente, aperturas, alimentos }
}

function Comprobacion({ ok, si, no }: { ok: boolean | null | undefined; si: string; no: string }) {
  if (ok === undefined) return <span className="sub">comprobando…</span>
  return <span className={ok ? 'ok' : 'aviso'}>{ok ? `✓ ${si}` : `• ${no}`}</span>
}

function Estado() {
  const { instalada, enLinea, persistente, aperturas, alimentos } = useEstado()


  return (
    <>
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
          <span>Veces abierta (guardado local)</span>
          <span>{aperturas ?? '…'}</span>
        </div>
        <div className="fila">
          <span>Base de alimentos en el móvil</span>
          <span className={alimentos.startsWith('✓') ? 'ok' : 'sub'}>{alimentos}</span>
        </div>
      </section>

    </>
  )
}
