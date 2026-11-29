import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { escalar } from '../core/nutricion';
import { NutricionDB, VERSION_ESQUEMA, ahoraISO, type Entrada } from './db';

const bases: NutricionDB[] = [];
function nuevaDB() {
  const d = new NutricionDB(`prueba-${Math.random()}`);
  bases.push(d);
  return d;
}

afterEach(async () => {
  for (const d of bases.splice(0)) await d.delete();
});

describe('Base de datos local', () => {
  it('abre con la versión de esquema esperada', async () => {
    const d = nuevaDB();
    await d.open();
    expect(d.verno).toBe(VERSION_ESQUEMA);
  });

  it('guarda y consulta entradas por fecha y comida', async () => {
    const d = nuevaDB();
    const t = ahoraISO();
    const base: Omit<Entrada, 'id' | 'comidaId'> = {
      fecha: '2026-11-29',
      tipo: 'alimento',
      nombre: 'Pan integral',
      cantidad: 45,
      unidad: 'g',
      gramos: 45,
      nutrientes: escalar({ kcal: 252, proteina: 12, grasa: 4, carbohidratosDisponibles: 43 }, 45),
      estado: 'comida',
      origen: 'busqueda',
      orden: 0,
      creadoEn: t,
      actualizadoEn: t,
    };
    await d.entradas.bulkAdd([
      { ...base, id: 'a', comidaId: 'desayuno' },
      { ...base, id: 'b', comidaId: 'cena' },
    ]);
    const desayuno = await d.entradas.where({ fecha: '2026-11-29', comidaId: 'desayuno' }).toArray();
    expect(desayuno).toHaveLength(1);
    expect(desayuno[0].nutrientes.kcal).toBeCloseTo(113.4, 5);
  });

  it('busca un alimento por código de barras', async () => {
    const d = nuevaDB();
    const t = ahoraISO();
    await d.alimentos.add({
      id: 'x',
      nombre: 'Pimientos del piquillo',
      nombreNormalizado: 'pimientos del piquillo',
      fuente: 'off',
      codigoBarras: '8420303400037',
      base: '100g',
      nutrientes: { kcal: 50, proteina: 1, grasa: 0, carbohidratosDisponibles: 11 },
      completitud: 4,
      creadoEn: t,
      actualizadoEn: t,
    });
    const a = await d.alimentos.where('codigoBarras').equals('8420303400037').first();
    expect(a?.nombre).toBe('Pimientos del piquillo');
  });
});
