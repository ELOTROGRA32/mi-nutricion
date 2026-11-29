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
  nota?: string;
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
}

export interface KV {
  clave: string;
  valor: unknown;
}

export const VERSION_ESQUEMA = 1;

export class NutricionDB extends Dexie {
  alimentos!: EntityTable<Alimento, 'id'>;
  entradas!: EntityTable<Entrada, 'id'>;
  dias!: EntityTable<DiaDiario, 'fecha'>;
  pesos!: EntityTable<RegistroPeso, 'id'>;
  usos!: EntityTable<UsoAlimento, 'id'>;
  favoritos!: EntityTable<Favorito, 'id'>;
  /** Perfil, objetivos, preferencias y metadatos (clave-valor) en la fase 0. */
  ajustes!: EntityTable<KV, 'clave'>;

  constructor(nombre = 'nutricion') {
    super(nombre);
    this.version(VERSION_ESQUEMA).stores({
      alimentos: 'id, nombreNormalizado, codigoBarras, fuente',
      entradas: 'id, fecha, [fecha+comidaId], alimentoId',
      dias: 'fecha',
      pesos: 'id, fecha',
      usos: '++id, [alimentoId+fechaHora], [comidaId+fechaHora]',
      favoritos: 'id, orden',
      ajustes: 'clave',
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
