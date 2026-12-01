/**
 * Base de datos local (IndexedDB con Dexie). Esquema v1 según 02_ESPECIFICACION/06_modelo_datos.md.
 * Solo se declaran los índices; los demás campos se guardan igualmente.
 */
import Dexie, { type EntityTable } from 'dexie';
import type { FuenteDatos, Nutrientes } from '../core/nutricion';

export interface Auditoria {
  creadoEn: string;
  actualizadoEn: string;
  borradoEn?: string;
}

export interface Alimento extends Auditoria {
  id: string;
  nombre: string;
  nombreNormalizado: string;
  marca?: string;
  fuente: FuenteDatos;
  idFuente?: string;
  codigoBarras?: string;
  base: '100g' | '100ml';
  densidadGml?: number;
  grupo?: string;
  seccionSuper?: string;
  nutrientes: Nutrientes;
  completitud: number;
  sinonimos?: string[];
  oculto?: boolean;
}

export interface Entrada extends Auditoria {
  id: string;
  fecha: string; // AAAA-MM-DD
  comidaId: string;
  tipo: 'alimento' | 'manual' | 'ia';
  alimentoId?: string;
  nombre: string;
  cantidad: number;
  unidad: 'g' | 'ml';
  gramos: number;
  nutrientes: Nutrientes; // copia calculada (RN-03)
  estado: 'comida' | 'planificada';
  grupoId?: string;
  /** Porción de un lote cocinado (REC-03): lo que queda del lote se calcula con estas entradas. */
  loteId?: string;
  origen: string;
  orden: number;
}

export interface DiaDiario {
  fecha: string;
  incompletoManual?: boolean;
  cerrado?: boolean;
  aguaMl?: number;
}

export interface RegistroPeso extends Auditoria {
  id: string;
  fecha: string;
  kg: number;
  /** % de grasa corporal medido ese día (opcional, entrega 11). */
  grasaPct?: number;
  nota?: string;
}

/** Pasos de un día (entrega 11). id = fecha (AAAA-MM-DD): un registro por día. */
export interface RegistroPasos extends Auditoria {
  id: string;
  fecha: string;
  pasos: number;
}

/** Sesión de entrenamiento (ENT-01…04, fase 2). Guarda la copia del MET y las kcal calculadas con el peso de ese día. */
export interface SesionEntreno extends Auditoria {
  id: string
  fecha: string // AAAA-MM-DD
  tipo: 'futbol' | 'cardio' | 'fuerza'
  modalidad?: 'partido' | 'entrenamiento' | 'pachanga'
  subtipo?: string
  intensidad?: string
  minutos: number
  distanciaKm?: number
  rpe?: number
  met: number
  pesoKg: number
  /** Gasto neto calculado: (MET − 1) × peso × horas. */
  kcalNetas: number
  /** Estimación prudente al guardar (kcalNetas × factor, redondeada hacia abajo; D16). Desde la v0.13.0. */
  kcalEstimadas?: number
  /** kcal escritas a mano por el usuario: si existen, son las que cuentan (D16). */
  kcalManual?: number
  notas?: string
}

/** Receta (REC-01, fase 2). Al guardarla se crea o actualiza su alimento derivado (alimentoId) con los nutrientes por 100 g. */
export interface Receta extends Auditoria {
  id: string
  nombre: string
  nombreNormalizado: string
  ingredientes: import('../core/recetas').Ingrediente[]
  pesoFinalG?: number
  raciones?: number
  pasos?: string
  alimentoId: string
}

/** Revisión semanal (SEG-06): el cálculo de ese día y lo que decidiste. */
export interface CheckIn extends Auditoria {
  id: string
  fecha: string // día en que se hizo la revisión
  desde: string
  hasta: string
  diasValidos: number
  pesajes: number
  deltaTendenciaKg?: number
  kcalMedia?: number
  kcalEntrenoMedia: number
  tdeeReal?: number
  tdeeSuavizado?: number
  propuestaKcal?: number
  objetivoAntesKcal: number
  decision: 'aceptar' | 'mantener' | 'saltar'
}

/** Fase de objetivo (SEG-07). Sin `fin` = fase actual. */
export interface Fase extends Auditoria {
  id: string
  tipo: 'perder' | 'mantener' | 'ganar'
  ritmoPctSemana: number
  inicio: string
  fin?: string
  pesoInicio?: number
  pesoObjetivo?: number
  resumen?: import('../core/fases').ResumenFase
}

/** Lote cocinado de una receta (REC-03). El peso restante se calcula con las entradas que lo usan. */
export interface Lote extends Auditoria {
  id: string
  recetaId: string
  nombre: string
  fecha: string // día en que se cocinó
  pesoTotalG: number
  /** Nutrientes por 100 g de esta tanda (ingredientes de la receta al cocinarla / peso del lote). */
  nutrientes100: import('../core/nutricion').Nutrientes
  raciones?: number
  terminadoEn?: string
}

export interface UsoAlimento {
  id?: number;
  alimentoId: string;
  comidaId: string;
  fechaHora: string;
  gramos: number;
}

export interface Favorito extends Auditoria {
  id: string;
  tipo: 'alimento' | 'receta';
  refId: string;
  gramos: number;
  comidaSugerida?: string;
  orden: number;
  /** Unidad de la cantidad guardada (g o ml); por defecto g. */
  unidad?: 'g' | 'ml';
}

/** Elemento de una comida habitual: copia de la entrada original (nombre, cantidad y nutrientes). */
export interface ItemHabitual {
  tipo: 'alimento' | 'manual' | 'ia'
  alimentoId?: string
  nombre: string
  cantidad: number
  unidad: 'g' | 'ml'
  gramos: number
  nutrientes: Entrada['nutrientes']
}

/** Comida habitual guardada (REC-04 manual), p. ej. «Mi desayuno de siempre». */
export interface ComidaHabitual extends Auditoria {
  id: string
  nombre: string
  comidaSugerida: string
  items: ItemHabitual[]
  orden: number
}

/** Versión del objetivo nutricional vigente desde una fecha (RN-14). */
export interface Objetivo extends Auditoria {
  id: string
  vigenteDesde: string // AAAA-MM-DD
  kcal: number
  proteina: number
  grasa: number
  carbohidratos: number
  fibra: number
  preset: string
  personalizado: boolean
  origen: 'calculo' | 'manual' | 'checkin' | 'importado'
  desglose?: { formula: string; bmr: number; pal: number; tdee: number; ajuste: number; ritmo: number }
}

export interface KV {
  clave: string;
  valor: unknown;
}

export const VERSION_ESQUEMA = 8;

export class NutricionDB extends Dexie {
  alimentos!: EntityTable<Alimento, 'id'>;
  entradas!: EntityTable<Entrada, 'id'>;
  dias!: EntityTable<DiaDiario, 'fecha'>;
  pesos!: EntityTable<RegistroPeso, 'id'>;
  usos!: EntityTable<UsoAlimento, 'id'>;
  favoritos!: EntityTable<Favorito, 'id'>
  objetivos!: EntityTable<Objetivo, 'id'>;
  habituales!: EntityTable<ComidaHabitual, 'id'>;
  pasos!: EntityTable<RegistroPasos, 'id'>;
  entrenos!: EntityTable<SesionEntreno, 'id'>;
  recetas!: EntityTable<Receta, 'id'>;
  lotes!: EntityTable<Lote, 'id'>;
  checkins!: EntityTable<CheckIn, 'id'>;
  fases!: EntityTable<Fase, 'id'>;
  /** Perfil, objetivos, preferencias y metadatos (clave-valor) en la fase 0. */
  ajustes!: EntityTable<KV, 'clave'>;

  constructor(nombre = 'nutricion') {
    super(nombre);
    this.version(1).stores({
      alimentos: 'id, nombreNormalizado, codigoBarras, fuente',
      entradas: 'id, fecha, [fecha+comidaId], alimentoId',
      dias: 'fecha',
      pesos: 'id, fecha',
      usos: '++id, [alimentoId+fechaHora], [comidaId+fechaHora]',
      favoritos: 'id, orden',
      ajustes: 'clave',
    })
    // v2 (fase 1, entrega 2): historial de objetivos
    this.version(2).stores({
      objetivos: 'id, vigenteDesde',
    });
    // v3 (fase 1, entrega 7): comidas habituales
    this.version(3).stores({
      habituales: 'id, orden',
    });
    // v4 (fase 1, entrega 11): pasos diarios. Solo añade una tabla: no toca los datos existentes.
    this.version(4).stores({
      pasos: 'id, fecha',
    });
    // v5 (fase 2, entrega 1): sesiones de entrenamiento. Solo añade una tabla: no toca los datos existentes.
    this.version(5).stores({
      entrenos: 'id, fecha',
    });
    // v6 (fase 2, entrega 4): recetas. Solo añade una tabla.
    this.version(6).stores({
      recetas: 'id, nombreNormalizado',
    });
    // v7 (fase 2, entrega 5): lotes cocinados. Solo añade una tabla.
    this.version(7).stores({
      lotes: 'id, recetaId, fecha',
    });
    // v8 (fase 2, entrega 8): revisiones semanales y fases. Solo añade tablas.
    this.version(8).stores({
      checkins: 'id, fecha',
      fases: 'id, inicio',
    });
  }
}

export const db = new NutricionDB();

export function ahoraISO(): string {
  return new Date().toISOString();
}

/** RT-30: pide al navegador almacenamiento persistente. */
export async function pedirAlmacenamientoPersistente(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
