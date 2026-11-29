import { useEffect, useRef, useState } from 'react'
import {
  borrarClaveIA,
  ErrorIA,
  guardarClaveIA,
  interpretarComida,
  leerClaveIA,
  MODELO_IA,
  prepararImagen,
  type ResultadoIA,
} from '../ia/cliente'
import { buscarEnOpenFoodFacts, crearDetector, type ProductoOFF } from './escaner'

/** Fase 0: pruebas técnicas en el iPhone (escáner, voz, IA). */
export default function Pruebas() {
  return (
    <>
      <PruebaEscaner />
      <PruebaVoz />
      <PruebaIA />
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
      <button className="boton" onClick={() => { setError(undefined); setActivo((a) => !a) }}>
        {activo ? 'Parar' : 'Abrir cámara'}
      </button>
      {error && <p className="aviso">{error}</p>}
      {codigo && (
        <div className="resultado">
          <div className="fila"><span>Código</span><span className="ok">{codigo}</span></div>
          {producto === undefined && <p className="sub">Buscando en Open Food Facts…</p>}
          {producto === null && <p className="aviso">No encontrado en Open Food Facts (o sin conexión).</p>}
          {producto && (
            <>
              <div className="fila"><span>Producto</span><span>{producto.nombre ?? '—'}</span></div>
              <div className="fila"><span>Marca</span><span>{producto.marca ?? '—'}</span></div>
              <div className="fila"><span>kcal / 100 g</span><span>{producto.kcal100 ?? '—'}</span></div>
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
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

function PruebaVoz() {
  const Ctor = (window as unknown as Record<string, unknown>).SpeechRecognition ??
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  const [texto, setTexto] = useState('')
  const [escuchando, setEscuchando] = useState(false)
  const [error, setError] = useState<string>()
  const rec = useRef<Reconocimiento | null>(null)

  const empezar = () => {
    if (!Ctor) return
    const r = new (Ctor as new () => Reconocimiento)()
    r.lang = 'es-ES'
    r.interimResults = true
    r.continuous = false
    r.onresult = (e) => {
      let t = ''
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript
      setTexto(t)
    }
    r.onerror = (e) => setError(`Error: ${e.error}`)
    r.onend = () => setEscuchando(false)
    rec.current = r
    setError(undefined)
    setEscuchando(true)
    r.start()
  }

  return (
    <section className="tarjeta">
      <h2>2 · Dictado por voz</h2>
      <p className="sub">
        Reconocimiento de voz del navegador: {Ctor ? <span className="ok">disponible</span> : <span className="aviso">no disponible</span>}
      </p>
      {Ctor ? (
        <button className="boton" onClick={() => (escuchando ? rec.current?.stop() : empezar())}>
          {escuchando ? 'Parar' : '🎙 Hablar'}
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

function PruebaIA() {
  const [clave, setClave] = useState<string>()
  const [nuevaClave, setNuevaClave] = useState('')
  const [texto, setTexto] = useState('2 huevos revueltos y una tostada con aceite')
  const [foto, setFoto] = useState<File>()
  const [cargando, setCargando] = useState(false)
  const [res, setRes] = useState<ResultadoIA>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    leerClaveIA().then(setClave)
  }, [])

  const probar = async () => {
    setCargando(true)
    setError(undefined)
    setRes(undefined)
    try {
      const imagen = foto ? await prepararImagen(foto) : undefined
      setRes(await interpretarComida({ texto, imagen }))
    } catch (e) {
      setError(e instanceof ErrorIA ? e.message : (e as Error).message)
    } finally {
      setCargando(false)
    }
  }

  return (
    <section className="tarjeta">
      <h2>3 · IA ({MODELO_IA})</h2>
      {!clave ? (
        <>
          <p className="sub">Pega tu clave de la API de Anthropic. Se guarda solo en este iPhone.</p>
          <input
            className="campo"
            type="password"
            placeholder="sk-ant-…"
            value={nuevaClave}
            onChange={(e) => setNuevaClave(e.target.value)}
            autoComplete="off"
          />
          <button
            className="boton"
            disabled={!nuevaClave.trim()}
            onClick={async () => { await guardarClaveIA(nuevaClave); setClave(nuevaClave.trim()); setNuevaClave('') }}
          >
            Guardar clave
          </button>
        </>
      ) : (
        <>
          <div className="fila">
            <span>Clave guardada</span>
            <button className="enlace" onClick={async () => { await borrarClaveIA(); setClave(undefined) }}>Borrar</button>
          </div>
          <textarea className="texto" rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <label className="sub">
            Foto opcional:{' '}
            <input type="file" accept="image/*" onChange={(e) => setFoto(e.target.files?.[0])} />
          </label>
          <button className="boton" disabled={cargando} onClick={probar}>
            {cargando ? 'Interpretando…' : 'Interpretar'}
          </button>
        </>
      )}
      {error && <p className="aviso">{error}</p>}
      {res && (
        <div className="resultado">
          {res.datos.alimentos.length === 0 && <p className="sub">No se han reconocido alimentos.</p>}
          {res.datos.alimentos.map((a, i) => (
            <div className="fila" key={i}>
              <span>{a.nombre}</span>
              <span>
                {Math.round(a.gramos)} {a.esBebida ? 'ml' : 'g'} <span className="sub">({a.confianza})</span>
              </span>
            </div>
          ))}
          <p className="pie">
            {res.tokensEntrada + res.tokensSalida} tokens · ≈ {res.costeUSD.toFixed(5)} $ · {(res.ms / 1000).toFixed(1)} s
          </p>
        </div>
      )}
    </section>
  )
}
