import { useEffect, useRef, useState } from 'react'
import { BarraInferior, HojaInferior, Tarjeta, useAvisos, type Seccion } from '../ui/componentes'
import { buscarEnOpenFoodFacts, crearDetector, type ProductoOFF } from './escaner'

/** Fase 0: pruebas técnicas en el iPhone (escáner y voz). La IA se descartó (D14). */
export default function Pruebas() {
  return (
    <>
      <PruebaEscaner />
      <PruebaVoz />
      <PruebaComponentes />
    </>
  )
}

function PruebaEscaner() {
  const video = useRef<HTMLVideoElement>(null)
  const [activo, setActivo] = useState(false)
  const [codigo, setCodigo] = useState<string>()
  const [producto, setProducto] = useState<ProductoOFF | null>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!activo) return
    let stream: MediaStream | undefined
    let parar = false
    const detector = crearDetector()
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        })
        if (!video.current) return
        video.current.srcObject = stream
        await video.current.play()
        while (!parar) {
          const codigos = await detector.detect(video.current)
          if (codigos.length > 0) {
            const c = codigos[0].rawValue
            setCodigo(c)
            setActivo(false)
            setProducto(undefined)
            try {
              setProducto(await buscarEnOpenFoodFacts(c))
            } catch {
              setProducto(null)
            }
            break
          }
          await new Promise((r) => setTimeout(r, 250))
        }
      } catch (e) {
        setError(`No se pudo usar la cámara: ${(e as Error).message}`)
        setActivo(false)
      }
    })()
    return () => {
      parar = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [activo])

  return (
    <section className="tarjeta">
      <h2>1 · Escáner de código de barras</h2>
      <p className="sub">Enfoca el código de un producto envasado.</p>
      {activo && <video ref={video} className="video" playsInline muted />}
      <button
        className="boton"
        onClick={() => {
          setError(undefined)
          setActivo((a) => !a)
        }}
      >
        {activo ? 'Parar' : 'Abrir cámara'}
      </button>
      {error && <p className="aviso">{error}</p>}
      {codigo && (
        <div className="resultado">
          <div className="fila">
            <span>Código</span>
            <span className="ok">{codigo}</span>
          </div>
          {producto === undefined && <p className="sub">Buscando en Open Food Facts…</p>}
          {producto === null && <p className="aviso">No encontrado en Open Food Facts (o sin conexión).</p>}
          {producto && (
            <>
              <div className="fila">
                <span>Producto</span>
                <span>{producto.nombre ?? '—'}</span>
              </div>
              <div className="fila">
                <span>Marca</span>
                <span>{producto.marca ?? '—'}</span>
              </div>
              <div className="fila">
                <span>kcal / 100 g</span>
                <span>{producto.kcal100 ?? '—'}</span>
              </div>
              <p className="pie">Datos: © Open Food Facts contributors</p>
            </>
          )}
        </div>
      )}
    </section>
  )
}

type Reconocimiento = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

const ERRORES_VOZ: Record<string, string> = {
  'not-allowed': 'Permiso de micrófono o de reconocimiento de voz denegado (Ajustes → Safari / la app).',
  'service-not-allowed': 'El reconocimiento de voz no está permitido en este dispositivo.',
  'no-speech': 'No se ha detectado voz. Prueba de nuevo.',
  'audio-capture': 'No se pudo usar el micrófono.',
  network: 'El reconocimiento de voz necesita conexión.',
  aborted: 'Dictado cancelado.',
}

/**
 * Dictado por voz. Corrección del cuelgue de la primera vez: se pide antes el permiso de micrófono
 * con getUserMedia (y se libera) y solo después se arranca el reconocimiento, con un tiempo máximo.
 */
function PruebaVoz() {
  const Ctor =
    (window as unknown as Record<string, unknown>).SpeechRecognition ??
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState<'parado' | 'permiso' | 'escuchando'>('parado')
  const [error, setError] = useState<string>()
  const rec = useRef<Reconocimiento | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(
    () => () => {
      clearTimeout(temporizador.current)
      rec.current?.abort()
    },
    [],
  )

  const terminar = () => {
    clearTimeout(temporizador.current)
    setEstado('parado')
  }

  const empezar = async () => {
    if (!Ctor) return
    setError(undefined)
    setEstado('permiso')
    try {
      // 1) Permiso de micrófono primero; se libera enseguida.
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      s.getTracks().forEach((t) => t.stop())
    } catch {
      setError(ERRORES_VOZ['not-allowed'])
      setEstado('parado')
      return
    }
    // 2) Reconocimiento con un margen para que iOS cierre el diálogo de permiso.
    await new Promise((r) => setTimeout(r, 300))
    const r = new (Ctor as new () => Reconocimiento)()
    r.lang = 'es-ES'
    r.interimResults = true
    r.continuous = false
    r.onresult = (e) => {
      let t = ''
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript
      setTexto(t)
    }
    r.onerror = (e) => {
      setError(ERRORES_VOZ[e.error] ?? `Error de voz: ${e.error}`)
      terminar()
    }
    r.onend = terminar
    rec.current = r
    try {
      r.start()
      setEstado('escuchando')
      // 3) Tiempo máximo de seguridad: 15 s.
      temporizador.current = setTimeout(() => r.stop(), 15000)
    } catch (e) {
      setError(`No se pudo iniciar el dictado: ${(e as Error).message}`)
      terminar()
    }
  }

  return (
    <section className="tarjeta">
      <h2>2 · Dictado por voz</h2>
      <p className="sub">
        Reconocimiento de voz del navegador:{' '}
        {Ctor ? <span className="ok">disponible</span> : <span className="aviso">no disponible</span>}
      </p>
      {Ctor ? (
        <button
          className="boton"
          disabled={estado === 'permiso'}
          onClick={() => (estado === 'escuchando' ? rec.current?.stop() : empezar())}
        >
          {estado === 'escuchando' ? 'Parar' : estado === 'permiso' ? 'Pidiendo permiso…' : '🎙 Hablar'}
        </button>
      ) : (
        <p className="sub">Alternativa: pulsa en el cuadro y usa el micrófono del teclado del iPhone.</p>
      )}
      <textarea
        className="texto"
        rows={3}
        placeholder="La transcripción aparecerá aquí (puedes editarla)"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      {error && <p className="aviso">{error}</p>}
    </section>
  )
}

/** Muestra del sistema de diseño básico (fase 0). */
function PruebaComponentes() {
  const { avisar } = useAvisos()
  const [hoja, setHoja] = useState(false)
  const [barra, setBarra] = useState(false)
  const [seccion, setSeccion] = useState<Seccion>('hoy')
  const [contador, setContador] = useState(3)

  return (
    <Tarjeta titulo="3 · Componentes de diseño">
      <p className="sub">Elementos que usará la app en la fase 1.</p>
      <button className="boton" onClick={() => setHoja(true)}>Abrir hoja inferior</button>
      <button
        className="boton"
        onClick={() => {
          const antes = contador
          setContador(antes - 1)
          avisar(`Elemento eliminado (quedan ${antes - 1})`, () => setContador(antes))
        }}
      >
        Borrar un elemento (con Deshacer) · {contador}
      </button>
      <button className="boton" onClick={() => setBarra((b) => !b)}>
        {barra ? 'Ocultar' : 'Mostrar'} barra inferior
      </button>
      <HojaInferior abierta={hoja} titulo="Editar entrada" alCerrar={() => setHoja(false)}>
        <div className="fila"><span>Pan integral</span><span>40 g</span></div>
        <p className="sub">101 kcal · P 4,8 g · C 17,2 g · G 1,6 g</p>
        <button className="boton" onClick={() => setHoja(false)}>Guardar</button>
      </HojaInferior>
      {barra && (
        <BarraInferior
          activa={seccion}
          alCambiar={setSeccion}
          alAnadir={() => avisar('Aquí se abrirá «Añadir»')}
        />
      )}
    </Tarjeta>
  )
}
