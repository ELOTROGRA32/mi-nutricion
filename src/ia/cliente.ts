/**
 * Cliente de IA (Claude). Decisión del usuario: Claude Haiku 5.5 (07_requisitos_tecnicos.md RT-40).
 * Uso personal: la clave la introduce el usuario y se guarda solo en el dispositivo (nunca en el código).
 * Principio D11.10: la IA identifica alimentos y gramos; los valores nutricionales saldrán de la base.
 */
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { db } from '../db/db'

export const MODELO_IA = 'claude-haiku-5-5'
/** Precios por millón de tokens (USD) para estimar el coste (RN-83). */
export const PRECIO_MTOK = { entrada: 0.1, salida: 0.5 }

const CLAVE = 'ia.clave'

export async function leerClaveIA(): Promise<string | undefined> {
  return (await db.ajustes.get(CLAVE))?.valor as string | undefined
}

export async function guardarClaveIA(clave: string): Promise<void> {
  await db.ajustes.put({ clave: CLAVE, valor: clave.trim() })
}

export async function borrarClaveIA(): Promise<void> {
  await db.ajustes.delete(CLAVE)
}

export const EsquemaAlimentos = z.object({
  alimentos: z.array(
    z.object({
      nombre: z.string().describe('Nombre del alimento en español, genérico y simple (p. ej. "huevo", "pan integral")'),
      gramos: z.number().describe('Cantidad estimada en gramos (o ml si es bebida)'),
      esBebida: z.boolean(),
      confianza: z.enum(['alta', 'media', 'baja']),
    }),
  ),
})
export type RespuestaAlimentos = z.infer<typeof EsquemaAlimentos>

const SISTEMA = `Eres un asistente que identifica alimentos para un diario nutricional en España.
Devuelve cada alimento por separado (no platos combinados): por ejemplo "tostada con aceite" son dos elementos, "pan" y "aceite de oliva".
Estima los gramos de forma realista con raciones habituales en España. Para bebidas, usa ml en el campo gramos y marca esBebida.
No calcules calorías ni nutrientes. Si no hay alimentos, devuelve una lista vacía.`

export interface ResultadoIA {
  datos: RespuestaAlimentos
  tokensEntrada: number
  tokensSalida: number
  costeUSD: number
  ms: number
}

export class ErrorIA extends Error {}

function crearCliente(clave: string) {
  return new Anthropic({ apiKey: clave, dangerouslyAllowBrowser: true, maxRetries: 1 })
}

/** Interpreta texto (o voz transcrita) o una foto. */
export async function interpretarComida(entrada: {
  texto?: string
  imagen?: { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' }
}): Promise<ResultadoIA> {
  const clave = await leerClaveIA()
  if (!clave) throw new ErrorIA('Falta la clave de la API. Introdúcela en el apartado de IA.')
  if (!navigator.onLine) throw new ErrorIA('Sin conexión: la IA necesita Internet.')

  const contenido: Anthropic.ContentBlockParam[] = []
  if (entrada.imagen) {
    contenido.push({
      type: 'image',
      source: { type: 'base64', media_type: entrada.imagen.mediaType, data: entrada.imagen.base64 },
    })
  }
  contenido.push({
    type: 'text',
    text: entrada.texto?.trim()
      ? `Lo que he comido: ${entrada.texto.trim()}`
      : 'Identifica los alimentos de la foto y estima sus gramos.',
  })

  const inicio = performance.now()
  try {
    const resp = await crearCliente(clave).messages.parse({
      model: MODELO_IA,
      max_tokens: 16000,
      system: SISTEMA,
      messages: [{ role: 'user', content: contenido }],
      output_config: { format: zodOutputFormat(EsquemaAlimentos) },
    })
    if (resp.stop_reason === 'refusal') throw new ErrorIA('La IA no ha podido procesar esta petición.')
    if (!resp.parsed_output) throw new ErrorIA('La respuesta de la IA no tiene el formato esperado.')
    const tokensEntrada = resp.usage.input_tokens
    const tokensSalida = resp.usage.output_tokens
    return {
      datos: resp.parsed_output,
      tokensEntrada,
      tokensSalida,
      costeUSD: (tokensEntrada * PRECIO_MTOK.entrada + tokensSalida * PRECIO_MTOK.salida) / 1e6,
      ms: performance.now() - inicio,
    }
  } catch (e) {
    if (e instanceof ErrorIA) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new ErrorIA('Clave de API no válida.')
    if (e instanceof Anthropic.PermissionDeniedError) throw new ErrorIA('La clave no tiene permiso para este modelo.')
    if (e instanceof Anthropic.RateLimitError) throw new ErrorIA('Demasiadas peticiones o sin saldo. Prueba más tarde.')
    if (e instanceof Anthropic.APIConnectionError) throw new ErrorIA('No se pudo conectar con la API (¿conexión o bloqueo del navegador?).')
    if (e instanceof Anthropic.APIError) throw new ErrorIA(`Error de la API (${e.status ?? '?'}): ${e.message}`)
    throw new ErrorIA(`Error inesperado: ${(e as Error).message}`)
  }
}

/** Reduce una foto a lado largo ≤ 1568 px en JPEG (RT-46) y la devuelve en base64. */
export async function prepararImagen(archivo: File): Promise<{ base64: string; mediaType: 'image/jpeg' }> {
  const bitmap = await createImageBitmap(archivo)
  const escala = Math.min(1, 1568 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * escala)
  canvas.height = Math.round(bitmap.height * escala)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8)
  return { base64: dataUrl.split(',')[1], mediaType: 'image/jpeg' }
}
