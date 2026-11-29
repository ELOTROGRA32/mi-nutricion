import { describe, expect, it } from 'vitest';
import {
  REPARTO_DEFECTO,
  bmrKatchMcArdle,
  bmrMifflin,
  calcularMacros,
  calcularObjetivoKcal,
  edadEn,
  estadoKcal,
  objetivoComida,
  pesoReferenciaProteina,
  restante,
  validarReparto,
} from './objetivos';

describe('RN-10 BMR', () => {
  it('hombre 30 años, 180 cm, 80 kg = 1780', () => {
    expect(bmrMifflin('H', 80, 180, 30)).toBe(1780);
  });
  it('mujer = −161', () => {
    expect(bmrMifflin('M', 60, 165, 30)).toBeCloseTo(600 + 1031.25 - 150 - 161, 9);
  });
  it('Katch-McArdle 80 kg 20 % = 1752,4', () => {
    expect(bmrKatchMcArdle(80, 20)).toBeCloseTo(1752.4, 9);
  });
  it('edad cumplida', () => {
    expect(edadEn(new Date(1996, 10, 30), new Date(2026, 10, 29))).toBe(29);
    expect(edadEn(new Date(1996, 10, 29), new Date(2026, 10, 29))).toBe(30);
  });
});

describe('RN-11/12/13 objetivo kcal', () => {
  const base = { bmr: 1780, pal: 1.55, pesoKg: 80, seguridad: { edad: 30 } };
  it('TDEE 2759; pérdida 0,5 %/sem → 2319', () => {
    const r = calcularObjetivoKcal({ ...base, tipo: 'perder', ritmoPctSemana: 0.5 });
    expect(r.tdee).toBeCloseTo(2759, 9);
    expect(r.ajuste).toBeCloseTo(-440, 9);
    expect(r.kcal).toBeCloseTo(2319, 9);
    expect(r.avisos).toHaveLength(0);
  });
  it('mantener = TDEE', () => {
    expect(calcularObjetivoKcal({ ...base, tipo: 'mantener', ritmoPctSemana: 0 }).kcal).toBeCloseTo(2759, 9);
  });
  it('limita el ritmo a 1 %/semana', () => {
    const r = calcularObjetivoKcal({ ...base, tipo: 'perder', ritmoPctSemana: 2 });
    expect(r.ritmoAplicado).toBe(1);
    expect(r.avisos.length).toBeGreaterThan(0);
  });
  it('nunca por debajo del BMR', () => {
    const r = calcularObjetivoKcal({ bmr: 1400, pal: 1.4, pesoKg: 60, seguridad: { edad: 30 }, tipo: 'perder', ritmoPctSemana: 1 });
    expect(r.kcal).toBe(1400);
    expect(r.ritmoAplicado).toBeLessThan(1);
  });
  it('menor de 18 → sin déficit', () => {
    const r = calcularObjetivoKcal({ ...base, seguridad: { edad: 17 }, tipo: 'perder', ritmoPctSemana: 0.5 });
    expect(r.kcal).toBeCloseTo(r.tdee, 9);
    expect(r.avisos.length).toBeGreaterThan(0);
  });
  it('embarazo → sin déficit', () => {
    const r = calcularObjetivoKcal({ ...base, seguridad: { edad: 30, embarazo: true }, tipo: 'perder', ritmoPctSemana: 0.5 });
    expect(r.ajuste).toBe(0);
  });
  it('ganar 0,25 %/sem → superávit', () => {
    const r = calcularObjetivoKcal({ ...base, tipo: 'ganar', ritmoPctSemana: 0.25 });
    expect(r.ajuste).toBeCloseTo(220, 9);
  });
});

describe('RN-15 macros', () => {
  it('80 kg equilibrado 2319 kcal: P 128, G 77,3, C resto', () => {
    const m = calcularMacros({ kcal: 2319, pesoKg: 80, alturaCm: 180, preset: 'equilibrado' });
    expect(m.proteina).toBeCloseTo(128, 9);
    expect(m.grasa).toBeCloseTo(77.3, 9);
    expect(m.carbohidratos).toBeCloseTo((2319 - 512 - 695.7) / 4, 6);
  });
  it('IMC ≥ 30 usa peso a IMC 25', () => {
    expect(pesoReferenciaProteina(110, 175)).toBeCloseTo(25 * 1.75 * 1.75, 9);
    expect(pesoReferenciaProteina(80, 180)).toBe(80);
  });
  it('grasa fuera de 20–35 % lanza error', () => {
    expect(() => calcularMacros({ kcal: 2000, pesoKg: 70, alturaCm: 175, preset: 'equilibrado', grasaPct: 40 })).toThrow();
  });
  it('carbohidratos nunca negativos', () => {
    const m = calcularMacros({ kcal: 800, pesoKg: 100, alturaCm: 190, preset: 'alto_proteina' });
    expect(m.carbohidratos).toBe(0);
  });
});

describe('RN-16/17/18 reparto, restantes y estado', () => {
  it('el reparto por defecto suma 100 %', () => {
    expect(validarReparto(REPARTO_DEFECTO)).toBe(true);
  });
  it('restante real nutriente a nutriente', () => {
    const dia = { kcal: 1880, proteina: 152, grasa: 64, carbohidratos: 180 };
    const desayuno = objetivoComida(dia, 25);
    expect(desayuno.kcal).toBe(470);
    const r = restante(desayuno, { kcal: 188, proteina: 13, grasa: 3, carbohidratos: 26 });
    expect(r.kcal).toBe(282);
    expect(r.proteina).toBe(38 - 13);
    expect(r.carbohidratos).toBe(45 - 26);
  });
  it('banda ±10 %', () => {
    expect(estadoKcal(1860, 1691)).toBe('en_rango');
    expect(estadoKcal(1900, 1691)).toBe('por_encima');
    expect(estadoKcal(1500, 1691)).toBe('por_debajo');
  });
});
