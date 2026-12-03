/** Compartir un archivo (hoja de compartir de iOS) o, si no se puede, descargarlo. */
export async function compartirArchivo(contenido: string, nombre: string, tipo: string): Promise<'compartido' | 'descargado' | 'cancelado'> {
  const archivo = new File([contenido], nombre, { type: tipo })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.share && nav.canShare?.({ files: [archivo] })) {
    try {
      await nav.share({ files: [archivo], title: nombre })
      return 'compartido'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelado'
    }
  }
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return 'descargado'
}

/** Nombre de archivo seguro a partir de un título («Lentejas con verduras» → «lentejas-con-verduras.md»). */
export function nombreArchivo(titulo: string, extension: string): string {
  const base = titulo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${base || 'archivo'}.${extension}`
}

/** Compartir un texto (hoja de compartir de iOS) o, si no se puede, copiarlo al portapapeles. */
export async function compartirTexto(texto: string, titulo: string): Promise<'compartido' | 'copiado' | 'cancelado' | 'error'> {
  if (navigator.share) {
    try {
      await navigator.share({ text: texto, title: titulo })
      return 'compartido'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelado'
    }
  }
  try {
    await navigator.clipboard.writeText(texto)
    return 'copiado'
  } catch {
    return 'error'
  }
}
