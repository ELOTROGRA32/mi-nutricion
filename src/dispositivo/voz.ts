/**
 * Dictado por voz con el reconocimiento del navegador (sin coste, sin IA).
 * Corrección del cuelgue de la primera vez (v0.0.3): se pide antes el permiso de micrófono con
 * getUserMedia (y se libera) y solo después se arranca el reconocimiento, con un tiempo máximo.
 */
import { useEffect, useRef, useState } from 'react'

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

const ERRORES: Record<string, string> = {
  'not-allowed': 'Permiso de micrófono o de reconocimiento de voz denegado (Ajustes → Safari / la app).',
  'service-not-allowed': 'El reconocimiento de voz no está permitido en este dispositivo.',
  'no-speech': 'No se ha detectado voz. Prueba de nuevo.',
  'audio-capture': 'No se pudo usar el micrófono.',
  network: 'El reconocimiento de voz necesita conexión.',
  aborted: 'Dictado cancelado.',
}

function constructor(): (new () => Reconocimiento) | undefined {
  const w = window as unknown as Record<string, unknown>
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => Reconocimiento) | undefined
}

/** Hook de dictado. `alTexto` recibe la transcripción acumulada de este dictado (también parcial). */
export function useDictado(alTexto: (t: string) => void) {
  const Ctor = constructor()
  const [estado, setEstado] = useState<'parado' | 'permiso' | 'escuchando'>('parado')
  const [error, setError] = useState<string>()
  const rec = useRef<Reconocimiento | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined)
  const callback = useRef(alTexto)
  callback.current = alTexto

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
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      s.getTracks().forEach((t) => t.stop())
    } catch {
      setError(ERRORES['not-allowed'])
      setEstado('parado')
      return
    }
    await new Promise((r) => setTimeout(r, 300))
    const r = new Ctor()
    r.lang = 'es-ES'
    r.interimResults = true
    r.continuous = false
    r.onresult = (e) => {
      let t = ''
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript
      callback.current(t)
    }
    r.onerror = (e) => {
      setError(ERRORES[e.error] ?? `Error de voz: ${e.error}`)
      terminar()
    }
    r.onend = terminar
    rec.current = r
    try {
      r.start()
      setEstado('escuchando')
      temporizador.current = setTimeout(() => r.stop(), 20000)
    } catch (e) {
      setError(`No se pudo iniciar el dictado: ${(e as Error).message}`)
      terminar()
    }
  }

  return {
    disponible: !!Ctor,
    estado,
    error,
    alternar: () => (estado === 'escuchando' ? rec.current?.stop() : estado === 'parado' ? empezar() : undefined),
  }
}
