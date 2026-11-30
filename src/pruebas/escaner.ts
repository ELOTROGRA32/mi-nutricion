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
