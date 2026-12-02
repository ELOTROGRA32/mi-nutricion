import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { aplicarTema, iniciarTema, leerPreferencias } from './db/preferencias'

// Tema (CONF-02): primero el de localStorage (sin parpadeo) y luego el guardado en la base.
iniciarTema()
leerPreferencias().then((p) => aplicarTema(p.tema)).catch(() => {})

// Actualizaciones: en iOS la app instalada casi nunca se cierra del todo, así que se busca versión
// nueva al volver a la app y cada 30 minutos. Con registerType 'autoUpdate' la página se recarga sola
// cuando la nueva versión está lista.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registro) {
    if (!registro) return
    const comprobar = () => {
      if (navigator.onLine) registro.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') comprobar()
    })
    setInterval(comprobar, 30 * 60 * 1000)
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
