/** Escáner de código de barras (P-06, ALI-03): detección automática, caché local + Open Food Facts, escaneo continuo. */
import { useEffect, useRef, useState } from 'react'
import { buscarPorCodigo } from '../db/alimentos'
import type { Alimento } from '../db/db'
import { crearDetector } from '../dispositivo/escaner'

export default function Escaner({
  anadidos,
  alEncontrar,
  alNoEncontrar,
  alCerrar,
}: {
  anadidos: number
  alEncontrar: (a: Alimento) => void
  /** El código no existe (o no hay conexión): se ofrece crear el alimento con el código ya relleno. */
  alNoEncontrar: (codigo: string) => void
  alCerrar: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [estado, setEstado] = useState<'camara' | 'buscando' | 'no_encontrado' | 'sin_conexion' | 'error'>('camara')
  const [codigo, setCodigo] = useState<string>()
  const [error, setError] = useState<string>()
  const [manual, setManual] = useState('')

  const resolver = async (c: string) => {
    setCodigo(c)
    setEstado('buscando')
    const r = await buscarPorCodigo(c)
    if (r.estado === 'encontrado') alEncontrar(r.alimento)
    else setEstado(r.estado)
  }

  useEffect(() => {
    if (estado !== 'camara') return
    let stream: MediaStream | undefined
    let parar = false
    const detector = crearDetector()
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (!video.current || parar) return
        video.current.srcObject = stream
        await video.current.play()
        while (!parar) {
          const codigos = await detector.detect(video.current)
          if (codigos.length > 0 && !parar) {
            parar = true
            resolver(codigos[0].rawValue)
            break
          }
          await new Promise((r) => setTimeout(r, 200))
        }
      } catch (e) {
        setError(`No se pudo usar la cámara: ${(e as Error).message}. Puedes escribir el código a mano.`)
        setEstado('error')
      }
    })()
    return () => {
      parar = true
      stream?.getTracks().forEach((t) => t.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado])

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCerrar}>
          ‹ Buscar
        </button>
        <span className="sub">{anadidos > 0 ? `${anadidos} añadido${anadidos > 1 ? 's' : ''}` : 'Escanear código'}</span>
      </header>

      {estado === 'camara' && (
        <section className="tarjeta escaner">
          <div className="escaner-visor">
            <video ref={video} className="video" playsInline muted />
            <div className="escaner-marco" />
          </div>
          <p className="sub centrado">Enfoca el código de barras del envase</p>
        </section>
      )}

      {estado === 'buscando' && (
        <section className="tarjeta">
          <p>Buscando el código {codigo}…</p>
        </section>
      )}

      {(estado === 'no_encontrado' || estado === 'sin_conexion') && codigo && (
        <section className="tarjeta">
          <h2>{estado === 'no_encontrado' ? 'Producto no encontrado' : 'Sin conexión'}</h2>
          <p className="sub">
            {estado === 'no_encontrado'
              ? `El código ${codigo} no está en tu móvil ni en Open Food Facts.`
              : `No se puede consultar Open Food Facts y el código ${codigo} no está guardado en tu móvil.`}{' '}
            Puedes crearlo con la tabla nutricional del envase; se guardará y la próxima vez lo reconocerá.
          </p>
          <button className="boton" onClick={() => alNoEncontrar(codigo)}>
            Crear con la etiqueta
          </button>
          <button className="boton boton-secundario" onClick={() => setEstado('camara')}>
            Escanear otro
          </button>
        </section>
      )}

      {error && <p className="aviso">{error}</p>}

      <section className="tarjeta">
        <h2>Escribir el código</h2>
        <input
          className="campo"
          inputMode="numeric"
          placeholder="Ej. 8412345678901"
          value={manual}
          onChange={(e) => setManual(e.target.value.replace(/\D/g, ''))}
          aria-label="Código de barras"
        />
        <button className="boton boton-secundario" disabled={manual.length < 6} onClick={() => resolver(manual)}>
          Buscar código
        </button>
      </section>
    </main>
  )
}
