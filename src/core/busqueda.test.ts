import { describe, expect, it } from 'vitest'
import datos from '../data/bedca.json'
import { buscar, crearIndice, distancia, erroresPermitidos, normalizar, palabras } from './busqueda'

type A = { nombre: string }
const indice = crearIndice<A>((datos as { alimentos: A[] }).alimentos, (a) => a.nombre)
const primeros = (q: string, n = 5) => buscar(indice, q, n).map((r) => r.item.nombre)

describe('normalización', () => {
  it('quita tildes, mayúsculas y signos', () => {
    expect(normalizar('Plátano, MADURO')).toBe('platano maduro')
  })
  it('descarta palabras vacías', () => {
    expect(palabras('pechuga de pollo a la plancha')).toEqual(['pechuga', 'pollo', 'plancha'])
  })
})

describe('tolerancia a errores', () => {
  it('1 error por cada 5 letras', () => {
    expect(erroresPermitidos('pan')).toBe(0)
    expect(erroresPermitidos('arroz')).toBe(1)
    expect(erroresPermitidos('garbanzos')).toBe(1)
    expect(erroresPermitidos('mantequilla')).toBe(2)
  })
  it('Damerau-Levenshtein con transposición', () => {
    expect(distancia('tomaet', 'tomate', 2)).toBe(1)
    expect(distancia('lechuga', 'lechugaa', 1)).toBe(1)
  })
})

describe('búsqueda con la base BEDCA real', () => {
  it('sin tilde encuentra con tilde', () => {
    expect(primeros('platano')).toContain('Plátano')
  })
  it('con un error de escritura', () => {
    expect(primeros('tomaet')[0]).toBe('Tomate')
  })
  it('varias palabras en cualquier orden', () => {
    expect(primeros('pechuga pollo').some((n) => n.startsWith('Pollo, pechuga'))).toBe(true)
  })
  it('el alimento simple va antes que los compuestos', () => {
    expect(primeros('arroz')[0]).toBe('Arroz')
  })
  it('sinónimos regionales', () => {
    expect(primeros('papa').some((n) => n.startsWith('Patata'))).toBe(true)
  })
  it('palabras cortas por prefijo', () => {
    expect(primeros('pan').some((n) => n.startsWith('Pan'))).toBe(true)
  })
  it('sin coincidencias → vacío', () => {
    expect(primeros('xyzxyz')).toEqual([])
  })
  it('es rápida (< 150 ms para 50 búsquedas)', () => {
    const t = performance.now()
    for (let i = 0; i < 50; i++) buscar(indice, 'yogur natural', 30)
    expect(performance.now() - t).toBeLessThan(150 * 50)
    expect((performance.now() - t) / 50).toBeLessThan(150)
  })
})
