/**
 * Sustituir un alimento (PLA-04, RN-65; fase 3 entrega 5). Funciones puras.
 *
 * - Criterio: el nutriente principal del alimento original. Es proteico si la proteína da ≥ 30 % de sus kcal,
 *   farináceo si los hidratos dan ≥ 50 %; si no, se iguala por kcal.
 * - Candidatos: mismo grupo BEDCA y mismo criterio. [DEC] Los proteicos pueden cambiarse entre carnes, pescados y
 *   huevos, y los farináceos entre cereales y legumbres, porque son el mismo tipo de alimento en un menú.
 *   Una receta solo se cambia por otra receta, igualando kcal.
 * - Gramos reescalados para dar la misma cantidad de ese nutriente, redondeados a 5 g (a 1 g por debajo de 20 g).
 *   Se descartan los que saldrían a menos del 40 % o más de 2,5 veces la cantidad original, o a más de 1 kg.
 * - Orden: perfil de macros más parecido; ayudan lo que ya sueles tomar y el mismo estado (crudo o cocinado).
 *   Como mucho 2 alternativas con la misma primera palabra («Pollo…»), para que haya variedad.
 * - Lo que no tomas (las exclusiones de «Para tu chat») nunca sale.
 */
import { normalizar } from './busqueda'
import { escalar, type Nutrientes } from './nutricion'

export type Criterio = 'proteina' | 'carbohidratos' | 'kcal'

export const NOMBRE_CRITERIO: Record<Criterio, string> = { proteina: 'proteína', carbohidratos: 'hidratos', kcal: 'kcal' }

export function criterioDe(n: Nutrientes): Criterio {
  if (!(n.kcal > 0)) return 'kcal'
  if ((4 * n.proteina) / n.kcal >= 0.3) return 'proteina'
  if ((4 * n.carbohidratosDisponibles) / n.kcal >= 0.5) return 'carbohidratos'
  return 'kcal'
}

export const valorCriterio = (n: Nutrientes, c: Criterio) => (c === 'proteina' ? n.proteina : c === 'carbohidratos' ? n.carbohidratosDisponibles : n.kcal)

const FAMILIAS: Partial<Record<Criterio, string[]>> = {
  proteina: ['Cárnicos y derivados', 'Pescados, moluscos, reptiles, crustáceos y derivados', 'Huevos y derivados'],
  carbohidratos: ['Cereales y derivados', 'Legumbres, semillas, frutos secos y derivados'],
}

const TUBERCULO = /^(patata|boniato|batata|yuca|mandioca)\b/

/** El «grupo» a efectos de sustituir: proteicos y farináceos se juntan; la patata cuenta como farináceo. */
function familia(grupo: string | undefined, nombre: string, c: Criterio): string | undefined {
  if (c === 'carbohidratos' && TUBERCULO.test(normalizar(nombre))) return 'farináceos'
  if (grupo && FAMILIAS[c]?.includes(grupo)) return c === 'proteina' ? 'proteicos' : 'farináceos'
  return grupo
}

function compatible(original: CandidatoSustitucion, c: CandidatoSustitucion, criterio: Criterio): boolean {
  if (!original.grupo) return true // alimento propio o escaneado sin grupo: basta con el mismo criterio
  return familia(original.grupo, original.nombre, criterio) === familia(c.grupo, c.nombre, criterio)
}

/**
 * Alimentos de todos los días: van primero, para que no salgan callos o langosta por parecerse en macros. [DEC]
 * Prefijos del nombre normalizado (BEDCA empieza por el alimento: «Pollo, pechuga…», «Merluza, congelada…»).
 */
const COMUNES = new RegExp(
  '^(' +
    [
      'pollo', 'pavo', 'ternera', 'vaca', 'buey', 'cerdo lomo', 'cerdo solomillo', 'lomo', 'conejo', 'cordero', 'jamon',
      'merluza', 'bacalao', 'salmon', 'atun', 'bonito', 'dorada', 'lubina', 'sardina', 'caballa', 'rape', 'lenguado', 'emperador', 'pez espada',
      'gamba', 'langostino', 'calamar', 'sepia', 'pulpo', 'mejillon', 'huevo', 'clara', 'tortilla', 'tofu', 'seitan',
      'arroz', 'pasta', 'macarron', 'espagueti', 'fideo', 'pan', 'avena', 'copos de avena', 'quinoa', 'cuscus', 'maiz', 'patata', 'boniato', 'batata',
      'lenteja', 'garbanzo', 'alubia', 'judia blanca', 'judia pinta', 'guisante', 'tortita',
      'manzana', 'pera', 'platano', 'naranja', 'mandarina', 'kiwi', 'fresa', 'freson', 'uva', 'melocoton', 'nectarina', 'ciruela', 'pina', 'melon',
      'sandia', 'mango', 'arandano', 'frambuesa', 'cereza', 'higo', 'albaricoque', 'papaya',
      'tomate', 'lechuga', 'pepino', 'zanahoria', 'calabacin', 'berenjena', 'pimiento', 'cebolla', 'brocoli', 'coliflor', 'espinaca', 'judia verde',
      'champinon', 'seta', 'esparrago', 'alcachofa', 'calabaza', 'repollo', 'col', 'acelga', 'puerro', 'canonigo', 'rucula',
      'leche', 'yogur', 'kefir', 'queso', 'cuajada', 'requeson',
      'aceite de oliva', 'aceite de girasol', 'aguacate', 'mantequilla', 'nuez', 'nueces', 'almendra', 'avellana', 'cacahuete', 'anacardo', 'pistacho', 'aceituna',
      'agua', 'cafe', 'te', 'zumo de naranja',
    ].join('|') +
    ')(?:s|es)?\\b',
)
export const esComun = (nombre: string) => COMUNES.test(normalizar(nombre))

const COCINADO = /\b(hervid|cocid|plancha|asad|frit|horno|guisad|saltead|vapor|rebozad|empanad|estofad|tostad)/
const CRUDO = /\b(crud|fresc)/
export function estadoCoccion(nombre: string): 'crudo' | 'cocinado' | undefined {
  const n = normalizar(nombre)
  if (COCINADO.test(n)) return 'cocinado'
  if (CRUDO.test(n)) return 'crudo'
  return undefined
}

/** ¿El nombre (o el grupo) contiene algo que no tomas? Por palabra: «cerdo» quita «Cerdo, lomo», no «Cerdolino». */
export function excluido(nombre: string, grupo: string | undefined, excluidos: string[]): boolean {
  const texto = ` ${normalizar(nombre)} ${grupo ? normalizar(grupo) : ''} `
  return excluidos.some((x) => {
    const t = normalizar(x)
    return !!t && texto.includes(` ${t}`)
  })
}

const reparto = (n: Nutrientes) => {
  const k = n.kcal > 0 ? n.kcal : 1
  return [(4 * n.proteina) / k, (4 * n.carbohidratosDisponibles) / k, (9 * n.grasa) / k]
}

export const redondearSustituto = (x: number) => (x < 20 ? Math.max(1, Math.round(x)) : Math.round(x / 5) * 5)

export interface CandidatoSustitucion {
  id: string
  nombre: string
  grupo?: string
  base: '100g' | '100ml'
  nutrientes: Nutrientes
}

export interface Alternativa {
  alimentoId: string
  nombre: string
  cantidad: number
  unidad: 'g' | 'ml'
  /** Ya escalados a la cantidad. */
  nutrientes: Nutrientes
  /** Lo has tomado antes. */
  habitual: boolean
}

export interface ResultadoSustitucion {
  criterio: Criterio
  /** Lo que aporta el original de ese nutriente (g, o kcal). */
  objetivo: number
  alternativas: Alternativa[]
}

export function alternativasPara(
  original: CandidatoSustitucion,
  porcion: { gramos: number; nutrientes: Nutrientes },
  candidatos: CandidatoSustitucion[],
  opciones: { excluidos?: string[]; usos?: Map<string, number>; max?: number; criterio?: Criterio } = {},
): ResultadoSustitucion {
  const { excluidos = [], usos = new Map(), max = 5 } = opciones
  const criterio = opciones.criterio ?? criterioDe(original.nutrientes)
  const objetivo = valorCriterio(porcion.nutrientes, criterio)
  const perfil = reparto(original.nutrientes)
  const estado = estadoCoccion(original.nombre)
  const nombreOriginal = normalizar(original.nombre)
  const puntuados: (Alternativa & { puntos: number; primera: string })[] = []
  if (!(objetivo > 0)) return { criterio, objetivo, alternativas: [] }
  for (const c of candidatos) {
    if (c.id === original.id || normalizar(c.nombre) === nombreOriginal) continue
    if (!(c.nutrientes.kcal > 0) || (!opciones.criterio && criterioDe(c.nutrientes) !== criterio)) continue
    if (!compatible(original, c, criterio)) continue
    if (excluido(c.nombre, c.grupo, excluidos)) continue
    const por100 = valorCriterio(c.nutrientes, criterio)
    if (!(por100 > 0)) continue
    const cantidad = redondearSustituto((objetivo / por100) * 100)
    if (cantidad > 1000 || cantidad < porcion.gramos * 0.4 || cantidad > porcion.gramos * 2.5) continue
    const p = reparto(c.nutrientes)
    const veces = usos.get(c.id) ?? 0
    const otroEstado = estado && estadoCoccion(c.nombre) && estadoCoccion(c.nombre) !== estado
    const puntos =
      Math.abs(p[0] - perfil[0]) + Math.abs(p[1] - perfil[1]) + Math.abs(p[2] - perfil[2]) + (otroEstado ? 0.3 : 0) + (c.grupo !== original.grupo ? 0.05 : 0) + (esComun(c.nombre) ? 0 : 0.6) - Math.min(veces, 10) * 0.04
    puntuados.push({
      alimentoId: c.id,
      nombre: c.nombre,
      cantidad,
      unidad: c.base === '100ml' ? 'ml' : 'g',
      nutrientes: escalar(c.nutrientes, cantidad),
      habitual: veces > 0,
      puntos,
      primera: normalizar(c.nombre).split(' ')[0],
    })
  }
  puntuados.sort((a, b) => a.puntos - b.puntos || a.nombre.localeCompare(b.nombre, 'es'))
  const porPrimera = new Map<string, number>()
  const alternativas: Alternativa[] = []
  for (const x of puntuados) {
    if (alternativas.length >= max) break
    const n = porPrimera.get(x.primera) ?? 0
    if (n >= 2) continue
    porPrimera.set(x.primera, n + 1)
    const { puntos: _p, primera: _f, ...alt } = x
    alternativas.push(alt)
  }
  return { criterio, objetivo, alternativas }
}
