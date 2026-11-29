/**
 * Lector de códigos de barras (ALI-03): ZXing en WebAssembly, servido desde la propia app
 * para que funcione sin conexión (Safari en iOS no tiene BarcodeDetector nativo).
 */
import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

let preparado = false

export function crearDetector() {
  if (!preparado) {
    prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
      },
    })
    preparado = true
  }
  return new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
}

export interface ProductoOFF {
  codigo: string
  nombre?: string
  marca?: string
  kcal100?: number
  proteinas100?: number
  carbohidratos100?: number
  grasas100?: number
}

/** Consulta pública a Open Food Facts (RT-11). Devuelve null si no existe. */
export async function buscarEnOpenFoodFacts(codigo: string): Promise<ProductoOFF | null> {
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(codigo)}.json?fields=product_name,product_name_es,brands,nutriments`
  const r = await fetch(url)
  if (!r.ok) return null
  const j = await r.json()
  if (j.status !== 1 || !j.product) return null
  const p = j.product
  const n = p.nutriments ?? {}
  return {
    codigo,
    nombre: p.product_name_es || p.product_name,
    marca: p.brands,
    kcal100: n['energy-kcal_100g'],
    proteinas100: n.proteins_100g,
    carbohidratos100: n.carbohydrates_100g,
    grasas100: n.fat_100g,
  }
}
