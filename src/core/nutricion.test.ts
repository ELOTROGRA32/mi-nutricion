import { describe, expect, it } from 'vitest';
import {
  carbohidratosNetos,
  carbohidratosTotales,
  escalar,
  kcalCalculadas,
  kcalIncoherentes,
  mlAGramos,
  normalizarCarbohidratos,
  redondearGramos,
  redondearKcal,
  salDesdeSodio,
  sumar,
  type Nutrientes,
} from './nutricion';

const panIntegral: Nutrientes = {
  kcal: 252,
  proteina: 12,
  grasa: 4,
  carbohidratosDisponibles: 43,
  fibra: 7,
};

describe('RN-01 escalar', () => {
  it('pan integral 45 g = 113,4 kcal (se muestra 113)', () => {
    const n = escalar(panIntegral, 45);
    expect(n.kcal).toBeCloseTo(113.4, 5);
    expect(redondearKcal(n.kcal)).toBe(113);
    expect(n.proteina).toBeCloseTo(5.4, 5);
  });
  it('mantiene ausentes los campos sin dato', () => {
    const n = escalar(panIntegral, 100);
    expect(n.sal).toBeUndefined();
    expect(n.fibra).toBe(7);
  });
  it('escala micronutrientes', () => {
    const n = escalar({ ...panIntegral, micros: { hierro: 2 } }, 50);
    expect(n.micros?.hierro).toBe(1);
  });
  it('rechaza cantidades negativas', () => {
    expect(() => escalar(panIntegral, -1)).toThrow();
  });
});

describe('RN-02 densidad', () => {
  it('leche 250 ml con densidad 1,03 = 257,5 g', () => {
    expect(mlAGramos(250, 1.03)).toBeCloseTo(257.5, 5);
  });
  it('por defecto 1 g/ml', () => {
    expect(mlAGramos(330)).toBe(330);
  });
});

describe('RN-04 suma sin error acumulado', () => {
  it('suma tres entradas con decimales', () => {
    const t = sumar([escalar(panIntegral, 33.3), escalar(panIntegral, 33.3), escalar(panIntegral, 33.4)]);
    expect(t.kcal).toBeCloseTo(252, 9);
    expect(redondearKcal(t.kcal)).toBe(252);
  });
  it('redondeo de gramos: un decimal < 10 g', () => {
    expect(redondearGramos(0.44)).toBe(0.4);
    expect(redondearGramos(9.96)).toBe(10);
    expect(redondearGramos(12.6)).toBe(13);
  });
});

describe('RN-05/06 carbohidratos', () => {
  it('etiqueta UE 50 g + 6 g fibra → totales 56, netos 50', () => {
    const disp = normalizarCarbohidratos(50, 6, 'off');
    const n: Nutrientes = { kcal: 0, proteina: 0, grasa: 0, carbohidratosDisponibles: disp, fibra: 6 };
    expect(carbohidratosTotales(n)).toBe(56);
    expect(carbohidratosNetos(n)).toBe(50);
  });
  it('USDA 56 g by difference + 6 g fibra → totales 56, netos 50', () => {
    const disp = normalizarCarbohidratos(56, 6, 'usda');
    const n: Nutrientes = { kcal: 0, proteina: 0, grasa: 0, carbohidratosDisponibles: disp, fibra: 6 };
    expect(carbohidratosTotales(n)).toBe(56);
    expect(carbohidratosNetos(n)).toBe(50);
  });
});

describe('RN-07/08 energía', () => {
  it('P30 C50 G10 = 410 kcal', () => {
    expect(kcalCalculadas({ proteina: 30, carbohidratosDisponibles: 50, grasa: 10 })).toBe(410);
  });
  it('la fibra aporta 2 kcal/g', () => {
    expect(kcalCalculadas({ proteina: 0, carbohidratosDisponibles: 0, grasa: 0, fibra: 10 })).toBe(20);
  });
  it('avisa si las kcal declaradas difieren más del 15 %', () => {
    expect(kcalIncoherentes({ kcal: 500, proteina: 30, carbohidratosDisponibles: 50, grasa: 10 })).toBe(true);
    expect(kcalIncoherentes({ kcal: 420, proteina: 30, carbohidratosDisponibles: 50, grasa: 10 })).toBe(false);
  });
});

describe('RN-32 sal', () => {
  it('0,4 g de sodio = 1 g de sal', () => {
    expect(salDesdeSodio(0.4)).toBeCloseTo(1, 9);
  });
});
