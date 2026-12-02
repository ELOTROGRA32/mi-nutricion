import { describe, expect, it } from 'vitest'
import { completarObjetivos, exportarRecetaMd, exportarRecetasMd, leerLineaAlimento, leerMd, leerValores, limpiarLinea } from './importarMd'

const LENTEJAS = `---
tipo: receta
nombre: Lentejas con verduras
raciones: 4
peso_final: 1800 g
etiquetas: comida, cena
tiempo: 45 min
---

## Ingredientes
- Lentejas pardinas (crudo): 300 g
- Zanahoria: 150 g
- Cebolla: 100 g
- Pimiento rojo: 100 g
- Aceite de oliva virgen extra: 20 g

## Pasos
1. Sofreír la verdura con el aceite.
2. Añadir las lentejas y agua; cocer 35 min.
`

describe('Líneas de alimento', () => {
  it('formatos de la especificación', () => {
    expect(leerLineaAlimento('Copos de avena: 60 g')).toMatchObject({ nombre: 'Copos de avena', cantidad: 60, unidad: 'g' })
    expect(leerLineaAlimento('Leche semidesnatada: 250 ml')).toMatchObject({ nombre: 'Leche semidesnatada', cantidad: 250, unidad: 'ml' })
    expect(leerLineaAlimento('120 g de pechuga de pollo')).toMatchObject({ nombre: 'pechuga de pollo', cantidad: 120 })
    expect(leerLineaAlimento('Arroz basmati (crudo): 70 g (pesado en crudo)')).toMatchObject({ nombre: 'Arroz basmati (crudo)', cantidad: 70, nota: 'pesado en crudo' })
    expect(leerLineaAlimento('Receta: Tortilla francesa: 1 ración')).toMatchObject({ nombre: 'Tortilla francesa', porcion: { n: 1, tipo: 'racion' } })
    expect(leerLineaAlimento('Patatas: 1,5 kg')).toMatchObject({ cantidad: 1500, unidad: 'g' })
    expect(leerLineaAlimento('Huevos: 2 unidades')).toMatchObject({ nombre: 'Huevos', porcion: { n: 2 } })
  })
  it('valores nutricionales por alimento', () => {
    const l = leerLineaAlimento('Copos de avena: 60 g · 225 kcal · P 8 g · C 35 g · G 4 g')
    expect(l).toMatchObject({ nombre: 'Copos de avena', cantidad: 60, valores: { kcal: 225, proteina: 8, carbohidratos: 35, grasa: 4 } })
    expect(leerValores('proteínas 17 g, carbohidratos 71 g, grasas 8 g')).toEqual({ proteina: 17, carbohidratos: 71, grasa: 8 })
  })
  it('errores típicos de los chats: negritas, emojis, aprox., «gr» y «gramos»', () => {
    expect(limpiarLinea('**Pollo** 🍗: aprox. 150 gr')).toBe('Pollo: 150 gr')
    expect(leerLineaAlimento(limpiarLinea('**Pollo** 🍗: aprox. 150 gr'))).toMatchObject({ nombre: 'Pollo', cantidad: 150 })
    expect(leerLineaAlimento('Arroz 70 gramos')).toMatchObject({ nombre: 'Arroz', cantidad: 70 })
    expect(leerLineaAlimento('Sal al gusto')).toBeUndefined()
  })
})

describe('Recetas', () => {
  it('receta de la especificación', () => {
    const { doc, noEntendidas, error } = leerMd(LENTEJAS)
    expect(error).toBeUndefined()
    expect(noEntendidas).toEqual([])
    if (doc?.tipo !== 'receta') throw new Error('tipo')
    const [r] = doc.recetas
    expect(r).toMatchObject({ nombre: 'Lentejas con verduras', raciones: 4, pesoFinalG: 1800 })
    expect(r.ingredientes.map((i) => i.cantidad)).toEqual([300, 150, 100, 100, 20])
    expect(r.pasos).toBe('1. Sofreír la verdura con el aceite.\n2. Añadir las lentejas y agua; cocer 35 min.')
  })
  it('varias recetas con «# Nombre» y raciones dentro', () => {
    const { doc } = leerMd(`---\ntipo: recetas\n---\n# Tortilla\nraciones: 1\n## Ingredientes\n- Huevo: 120 g\n- Aceite de oliva: 5 g\n\n# Ensalada\n## Ingredientes\n- Lechuga: 100 g\n`)
    if (doc?.tipo !== 'receta') throw new Error('tipo')
    expect(doc.recetas.map((r) => [r.nombre, r.raciones, r.ingredientes.length])).toEqual([
      ['Tortilla', 1, 2],
      ['Ensalada', undefined, 1],
    ])
  })
  it('sin cabecera, con tabla Markdown, texto del chat y líneas raras', () => {
    const texto = `¡Claro! Aquí tienes la receta:\n\n# 🍝 Pasta con atún\n**Raciones:** 2\n\n## Ingredientes\n| Ingrediente | Cantidad |\n|---|---|\n| Pasta | 160 g |\n| Atún al natural | 2 latas |\n| Tomate frito | 100 g |\n- Sal al gusto\n\n## Elaboración\n- Cocer la pasta.\n`
    const { doc, noEntendidas } = leerMd(texto)
    if (doc?.tipo !== 'receta') throw new Error('tipo')
    const [r] = doc.recetas
    expect(r.nombre).toBe('Pasta con atún')
    expect(r.raciones).toBe(2)
    expect(r.ingredientes.map((i) => i.nombre)).toEqual(['Pasta', 'Atún al natural', 'Tomate frito'])
    expect(r.ingredientes[1].porcion).toMatchObject({ n: 2, tipo: 'lata' })
    expect(noEntendidas).toEqual(['- Sal al gusto'])
    expect(r.pasos).toBe('1. Cocer la pasta.')
  })
  it('lista: todavía no; plan vacío o sin tipo reconocible: error claro', () => {
    expect(leerMd('---\ntipo: lista\n---\n- Pan: 1 g').error).toMatch(/próxima versión/)
    expect(leerMd('---\ntipo: plan\n---\n# Lunes').error).toMatch(/ninguna comida/)
    expect(leerMd('hola que tal').error).toMatch(/tipo: receta/)
    expect(leerMd('   ').error).toMatch(/vacío/)
  })
  it('ida y vuelta: exportar e importar da la misma receta', () => {
    const nutr = (k: number) => ({ kcal: k, proteina: k / 20, grasa: k / 50, carbohidratosDisponibles: k / 10 })
    const receta = {
      nombre: 'Pollo, al curry',
      raciones: 4,
      pesoFinalG: 1250,
      pasos: '1. Dorar.\n2. Cocer.',
      ingredientes: [
        { alimentoId: 'a', nombre: 'Pollo, pechuga, plancha', cantidad: 1000, unidad: 'g' as const, gramos: 1000, nutrientes: nutr(1200) },
        { alimentoId: 'b', nombre: 'Leche de coco', cantidad: 200.5, unidad: 'ml' as const, gramos: 200, nutrientes: nutr(400) },
      ],
    }
    const md = exportarRecetaMd(receta)
    expect(md).toContain('peso_final: 1250 g')
    expect(md).toContain('- Pollo, pechuga, plancha: 1000 g · 1200 kcal')
    const { doc, noEntendidas } = leerMd(md)
    expect(noEntendidas).toEqual([])
    if (doc?.tipo !== 'receta') throw new Error('tipo')
    const [r] = doc.recetas
    expect(r).toMatchObject({ nombre: 'Pollo, al curry', raciones: 4, pesoFinalG: 1250, pasos: receta.pasos })
    expect(r.ingredientes.map((i) => [i.nombre, i.cantidad, i.unidad, i.valores?.kcal])).toEqual([
      ['Pollo, pechuga, plancha', 1000, 'g', 1200],
      ['Leche de coco', 200.5, 'ml', 400],
    ])
    const varias = leerMd(exportarRecetasMd([receta, { ...receta, nombre: 'Otra' }]))
    if (varias.doc?.tipo !== 'receta') throw new Error('tipo')
    expect(varias.doc.recetas.map((x) => [x.nombre, x.raciones, x.pesoFinalG, x.ingredientes.length])).toEqual([
      ['Pollo, al curry', 4, 1250, 2],
      ['Otra', 4, 1250, 2],
    ])
  })
})

describe('Objetivos', () => {
  const OBJ = `---\ntipo: objetivos\nnombre: Dieta nutricionista diciembre\n---\n\n- kcal: 2300\n- proteinas: 160 g\n- grasas: 70 g\n- carbohidratos: 250 g\n- fibra: 30 g\n\n## Reparto\n- Desayuno: 25 %\n- Comida: 35 %\n- Merienda: 10 %\n- Cena: 30 %\n`
  it('ejemplo de la especificación', () => {
    const { doc, nombre, noEntendidas } = leerMd(OBJ)
    expect(nombre).toBe('Dieta nutricionista diciembre')
    expect(noEntendidas).toEqual([])
    if (doc?.tipo !== 'objetivos') throw new Error('tipo')
    expect(doc.objetivos).toMatchObject({ kcal: 2300, proteina: 160, grasa: 70, carbohidratos: 250, fibra: 30 })
    expect(doc.objetivos.reparto).toHaveLength(4)
    const c = completarObjetivos(doc.objetivos)
    expect(c.valores?.kcal).toBe(2300)
    expect(c.avisos).toEqual([]) // 640 + 1000 + 630 = 2270, dentro del 10 %
  })
  it('detecta el tipo sin cabecera, entiende «2.300 kcal» y calcula el macro que falta', () => {
    const { doc } = leerMd('Calorías: 2.300 kcal\nProteínas: 160 g\nGrasas: 70 g')
    if (doc?.tipo !== 'objetivos') throw new Error('tipo')
    const c = completarObjetivos(doc.objetivos)
    expect(c.valores?.carbohidratos).toBeCloseTo((2300 - 640 - 630) / 4, 6)
    expect(c.avisos[0]).toMatch(/carbohidratos no venían/)
  })
  it('avisa si los macros no cuadran y rechaza lo absurdo', () => {
    expect(completarObjetivos({ kcal: 2000, proteina: 200, grasa: 100, carbohidratos: 300, reparto: [] }).avisos[0]).toMatch(/más de un 10 %/)
    expect(completarObjetivos({ kcal: 200, proteina: 10, grasa: 5, carbohidratos: 30, reparto: [] }).error).toMatch(/no parece/)
    expect(completarObjetivos({ kcal: 2000, reparto: [] }).error).toMatch(/Faltan datos/)
  })
})

describe('Alimentos', () => {
  it('ejemplo de la especificación y varios en un archivo', () => {
    const { doc, noEntendidas } = leerMd(`---\ntipo: alimentos\n---\n\n# Pan de espelta (marca X)\n- base: 100 g\n- kcal: 250\n- grasas: 3,5\n- saturadas: 0,6\n- carbohidratos: 45\n- azucares: 2\n- fibra: 6\n- proteinas: 10\n- sal: 1,1\n- codigo_barras: 8400000000000\n\n# Bebida de avena\n- base: 100 ml\n- energía: 180 kJ\n- proteínas: 1\n- color: beige\n`)
    if (doc?.tipo !== 'alimentos') throw new Error('tipo')
    expect(doc.alimentos[0]).toEqual({ nombre: 'Pan de espelta (marca X)', base: '100g', kcal: 250, grasa: 3.5, saturadas: 0.6, carbohidratos: 45, azucares: 2, fibra: 6, proteina: 10, sal: 1.1, codigoBarras: '8400000000000' })
    expect(doc.alimentos[1]).toMatchObject({ nombre: 'Bebida de avena', base: '100ml', kj: 180, proteina: 1 })
    expect(noEntendidas).toEqual(['- color: beige'])
  })
})
