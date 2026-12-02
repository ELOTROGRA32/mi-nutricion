import { describe, expect, it } from 'vitest'
import { fechasPlan, inicioPropuesto, leerFecha, leerMd, planSinFecha, type PlanMd } from './importarMd'

const EJEMPLO = `---
tipo: plan
nombre: Semana definición diciembre
inicio: 2026-12-01
---

# Lunes · 1545 kcal · P 84 g · C 154 g · G 63 g

## Desayuno · 450 kcal · P 17 g · C 71 g · G 8 g
- Copos de avena: 60 g · 225 kcal · P 8 g · C 35 g · G 4 g
- Leche semidesnatada: 250 ml
- Plátano: 120 g

## Comida · 535 kcal · P 41 g · C 60 g · G 14 g
- Pechuga de pollo: 150 g
- Arroz blanco (crudo): 70 g
- Aceite de oliva virgen extra: 10 g
- Ensalada mixta: 150 g

## Merienda · 280 kcal · P 8 g · C 6 g · G 26 g
- Yogur griego natural: 125 g
- Nueces: 20 g

## Cena · 280 kcal · P 18 g · C 17 g · G 15 g
- Receta: Tortilla francesa de 2 huevos: 1 ración
- Pan integral: 40 g

# Martes
## Desayuno · 400 kcal · P 20 g · C 50 g · G 10 g
- Pan integral: 60 g
`

const planDe = (t: string): PlanMd => {
  const l = leerMd(t)
  if (l.doc?.tipo !== 'plan') throw new Error(l.error ?? 'no es plan')
  return l.doc.plan
}

describe('Leer un plan .md (IMP-01)', () => {
  it('el ejemplo del formato: días, comidas, alimentos y valores', () => {
    const l = leerMd(EJEMPLO)
    expect(l.noEntendidas).toEqual([])
    expect(l.nombre).toBe('Semana definición diciembre')
    const p = planDe(EJEMPLO)
    expect(p.inicio).toBe('2026-12-01')
    expect(p.dias.map((d) => [d.titulo, d.diaSemana, d.comidas.length])).toEqual([
      ['Lunes', 1, 4],
      ['Martes', 2, 1],
    ])
    const [lunes] = p.dias
    expect(lunes.valores).toEqual({ kcal: 1545, proteina: 84, carbohidratos: 154, grasa: 63 })
    expect(lunes.comidas[0]).toMatchObject({ nombre: 'Desayuno', valores: { kcal: 450, proteina: 17, carbohidratos: 71, grasa: 8 } })
    expect(lunes.comidas[0].alimentos.map((a) => [a.nombre, a.cantidad, a.unidad])).toEqual([
      ['Copos de avena', 60, 'g'],
      ['Leche semidesnatada', 250, 'ml'],
      ['Plátano', 120, 'g'],
    ])
    expect(lunes.comidas[0].alimentos[0].valores?.kcal).toBe(225)
    expect(lunes.comidas[3].alimentos[0]).toMatchObject({ nombre: 'Tortilla francesa de 2 huevos', porcion: { n: 1, tipo: 'racion' } })
    expect(lunes.comidas.flatMap((c) => c.alimentos)).toHaveLength(11)
  })

  it('tolera lo típico de los chats: texto antes, negritas, emojis, «gr», «Día 1», ### y totales', () => {
    const t = `¡Claro! Aquí tienes tu menú:

# Menú semanal 🥗

## **Día 1**
### 🍳 Desayuno (aprox. 450 kcal, proteínas 20 g, carbohidratos 60 g, grasas 12 g)
* **Avena**: 60 gr
* Leche semidesnatada - 250 ml
### Comida
1. 150 g de pechuga de pollo
2. Arroz: 70 gramos
- Total: 600 kcal · P 45 g · C 70 g · G 12 g

## Día 2
### Cena
| Alimento | Cantidad |
|---|---|
| Merluza | 200 g |
| Patata | 150 g |

**Total del día: 1800 kcal**

Espero que te sirva 😊`
    const l = leerMd(`---\ntipo: plan\n---\n${t}`)
    expect(l.noEntendidas).toEqual([])
    const p = planDe(`---\ntipo: plan\n---\n${t}`)
    expect(p.dias.map((d) => d.titulo)).toEqual(['Día 1', 'Día 2'])
    const [d1, d2] = p.dias
    expect(d1.comidas.map((c) => c.nombre)).toEqual(['Desayuno', 'Comida'])
    expect(d1.comidas[0].valores).toEqual({ kcal: 450, proteina: 20, carbohidratos: 60, grasa: 12 })
    expect(d1.comidas[0].alimentos.map((a) => [a.nombre, a.cantidad])).toEqual([
      ['Avena', 60],
      ['Leche semidesnatada', 250],
    ])
    expect(d1.comidas[1].alimentos.map((a) => [a.nombre, a.cantidad])).toEqual([
      ['pechuga de pollo', 150],
      ['Arroz', 70],
    ])
    expect(d1.comidas[1].valores?.kcal).toBe(600)
    expect(d2.comidas[0].alimentos.map((a) => [a.nombre, a.cantidad])).toEqual([
      ['Merluza', 200],
      ['Patata', 150],
    ])
    expect(d2.valores?.kcal).toBe(1800)
    expect(planSinFecha(p)).toBe(true)
  })

  it('sin días: un solo día; lo que no entiende no se pierde', () => {
    const p = leerMd(`---\ntipo: menu\n---\n## Desayuno\n- Avena: 60 g\n- canela al gusto\n## Cena\n- Merluza: 200 g`)
    expect(p.doc?.tipo).toBe('plan')
    expect(p.noEntendidas).toEqual(['- canela al gusto'])
    const plan = planDe(`---\ntipo: plan\n---\n## Desayuno\n- Avena: 60 g`)
    expect(plan.dias).toHaveLength(1)
    expect(plan.dias[0].titulo).toBe('Día 1')
  })

  it('días con fecha en el título y fechas en otros formatos', () => {
    expect(leerFecha('Lunes 01/12/2026')).toBe('2026-12-01')
    expect(leerFecha('2026-12-1')).toBe('2026-12-01')
    expect(leerFecha('3-12-26')).toBe('2026-12-03')
    const p = planDe(`---\ntipo: plan\n---\n# 2026-12-07 · 1800 kcal\n## Comida\n- Arroz: 70 g`)
    expect(p.dias[0]).toMatchObject({ fecha: '2026-12-07', valores: { kcal: 1800 } })
    expect(planSinFecha(p)).toBe(false)
  })

  it('un plan vacío da un error claro', () => {
    expect(leerMd(`---\ntipo: plan\n---\n# Lunes\nNada`).error).toMatch(/ninguna comida/)
  })
})

describe('Fechas del plan', () => {
  // 2026-12-02 es miércoles.
  it('días seguidos desde el inicio', () => {
    expect(fechasPlan([{}, {}, {}], '2026-12-02')).toEqual(['2026-12-02', '2026-12-03', '2026-12-04'])
  })
  it('los días de la semana caen en su día', () => {
    expect(fechasPlan([{ diaSemana: 1 }, { diaSemana: 2 }, { diaSemana: 4 }], '2026-12-07')).toEqual(['2026-12-07', '2026-12-08', '2026-12-10'])
    // Inicio un miércoles con un plan que empieza el lunes → el lunes siguiente.
    expect(fechasPlan([{ diaSemana: 1 }, { diaSemana: 7 }], '2026-12-02')).toEqual(['2026-12-07', '2026-12-13'])
    // Lunes … domingo y otra vez lunes → semana siguiente.
    expect(fechasPlan([{ diaSemana: 7 }, { diaSemana: 1 }], '2026-12-06')).toEqual(['2026-12-06', '2026-12-07'])
  })
  it('la fecha escrita manda', () => {
    expect(fechasPlan([{ fecha: '2026-12-20' }, {}], '2026-12-02')).toEqual(['2026-12-20', '2026-12-21'])
  })
  it('inicio propuesto: el próximo día con ese nombre (hoy incluido) o mañana', () => {
    expect(inicioPropuesto({ dias: [{ diaSemana: 1 }] }, '2026-12-02')).toBe('2026-12-07')
    expect(inicioPropuesto({ dias: [{ diaSemana: 3 }] }, '2026-12-02')).toBe('2026-12-02')
    expect(inicioPropuesto({ dias: [{}] }, '2026-12-02')).toBe('2026-12-03')
    expect(inicioPropuesto({ inicio: '2026-12-10', dias: [] }, '2026-12-02')).toBe('2026-12-10')
  })
})

describe('Instrucciones para tu chat', () => {
  it('el ejemplo de menú que copian se vuelve a leer como un plan con tus comidas', async () => {
    const { instruccionesChat } = await import('./importarMd')
    const t = instruccionesChat({ comidas: [{ nombre: 'Desayuno', porcentaje: 30 }, { nombre: 'Almuerzo', porcentaje: 40 }, { nombre: 'Cena', porcentaje: 30 }] })
    const ejemplo = t.slice(t.indexOf('---\ntipo: plan'), t.indexOf('# Martes'))
    const p = planDe(ejemplo)
    expect(p.dias).toHaveLength(1)
    expect(p.dias[0].comidas.map((c) => c.nombre)).toEqual(['Desayuno', 'Almuerzo'])
    expect(p.dias[0].comidas.flatMap((c) => c.alimentos)).toHaveLength(6)
  })
})
