import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { exportarRecetaMd, leerMd } from '../core/importarMd'
import { REPARTO_DEFECTO } from '../core/objetivos'
import { exportarDatos, leerCopia } from './copia'
import { NutricionDB } from './db'
import { listarEquivalencias, olvidarEquivalencia, recordarEquivalencias } from './equivalencias'
import { aplicarObjetivos, deshacerAlimentos, deshacerObjetivos, deshacerRecetas, importarAlimentos, importarRecetas, prepararObjetivos, prepararRecetas, problemasReceta } from './importar'
import { guardarObjetivoManual, leerReparto, objetivoVigente } from './perfil'
import { listarRecetas } from './recetas'
import { interpretarYEmparejar } from './registroTexto'

// Una sola base para todo el archivo (el índice de búsqueda se guarda en memoria).
const d = new NutricionDB(`importar-${Math.random()}`)
beforeAll(async () => {
  await d.open()
})
afterAll(async () => {
  await d.delete()
})

const RECETA = `---\ntipo: receta\nnombre: Lentejas con verduras\nraciones: 4\npeso_final: 1800 g\n---\n## Ingredientes\n- Lentejas pardinas (crudo): 300 g\n- Zanahoria: 150 g\n- Cebolla: 100 g\n- Aceite de oliva virgen extra: 20 g\n## Pasos\n1. Cocer.\n`
const recetasDe = (texto: string) => {
  const l = leerMd(texto)
  if (l.doc?.tipo !== 'receta') throw new Error('no es receta')
  return l.doc.recetas
}

describe('Importar recetas (IMP-02) y memoria de equivalencias (IMP-06)', () => {
  it('empareja, importa, recuerda lo elegido y se deshace', async () => {
    const [r] = await prepararRecetas(recetasDe(RECETA), d)
    expect(r.ingredientes).toHaveLength(4)
    expect(r.ingredientes.every((p) => p.alimento)).toBe(true)
    expect(problemasReceta(r)).toEqual([])
    // El usuario cambia la zanahoria por otra alternativa: se recordará.
    const zana = r.ingredientes[1]
    const otra = zana.alternativas.find((a) => a.id !== zana.alimento!.id)!
    r.ingredientes[1] = { ...zana, alimento: otra }
    const ids = await importarRecetas([r], d)
    const [creada] = await listarRecetas(d)
    expect(creada).toMatchObject({ nombre: 'Lentejas con verduras', raciones: 4, pesoFinalG: 1800, pasos: '1. Cocer.' })
    expect(creada.ingredientes.map((i) => i.gramos)).toEqual([300, 150, 100, 20])

    // Segunda importación: la zanahoria sale sola (recordada); también en el registro por texto.
    const [r2] = await prepararRecetas(recetasDe(RECETA), d)
    expect(r2.repetida).toBe(true)
    expect(r2.ingredientes[1]).toMatchObject({ estado: 'recordado', alimento: { id: otra.id } })
    const [porTexto] = await interpretarYEmparejar('100 g de zanahoria', d)
    expect(porTexto.alimento!.id).toBe(otra.id)
    expect((await listarEquivalencias(d)).map((e) => e.nombre)).toContain('Zanahoria')

    await deshacerRecetas(ids, d)
    expect(await listarRecetas(d)).toHaveLength(0)
  }, 30000)

  it('olvidar una equivalencia; la memoria va en la copia de seguridad', async () => {
    const pan = (await d.alimentos.where('fuente').equals('bedca').filter((a) => a.nombreNormalizado.startsWith('pan')).first())!
    await recordarEquivalencias([{ nombre: 'Pan de mi panadería', alimentoId: pan.id }], d)
    const { copia } = leerCopia(JSON.stringify(await exportarDatos(d)))
    expect(JSON.stringify(copia!.tablas.ajustes)).toContain('Pan de mi panadería')
    const e = (await listarEquivalencias(d)).find((x) => x.nombre === 'Pan de mi panadería')!
    expect(e.alimento?.id).toBe(pan.id)
    await olvidarEquivalencia(e.clave, d)
    expect((await listarEquivalencias(d)).some((x) => x.nombre === 'Pan de mi panadería')).toBe(false)
  })

  it('ida y vuelta: exportar una receta e importarla da los mismos ingredientes (nombre exacto)', async () => {
    const [r] = await prepararRecetas(recetasDe(RECETA), d)
    await importarRecetas([r], d)
    const [creada] = await listarRecetas(d)
    const [vuelta] = await prepararRecetas(recetasDe(exportarRecetaMd(creada)), d)
    expect(vuelta.ingredientes.map((p) => p.alimento!.id)).toEqual(creada.ingredientes.map((i) => i.alimentoId))
    expect(vuelta.ingredientes.map((p) => p.cantidad)).toEqual([300, 150, 100, 20])
    expect(vuelta.ingredientes.every((p) => p.estado === 'exacto' || p.estado === 'recordado')).toBe(true)
  })

  it('un ingrediente sin coincidencia impide importar hasta resolverlo', async () => {
    const [r] = await prepararRecetas(recetasDe('---\ntipo: receta\nnombre: Rara\n---\n## Ingredientes\n- Xqzwv: 100 g\n'), d)
    expect(r.ingredientes[0].estado).toBe('sin')
    expect(problemasReceta(r)[0]).toMatch(/sin completar/)
    await expect(importarRecetas([r], d)).rejects.toThrow()
  })
})

describe('Importar objetivos (IMP-03)', () => {
  it('nueva versión «importado» con reparto; deshacer deja todo como estaba', async () => {
    const hoy = new Date('2026-12-01T12:00:00')
    await guardarObjetivoManual({ kcal: 2200, proteina: 150, grasa: 70, carbohidratos: 240 }, hoy, d)
    const l = leerMd('---\ntipo: objetivos\n---\n- kcal: 2300\n- proteinas: 160 g\n- grasas: 70 g\n- carbohidratos: 250 g\n## Reparto\n- Desayuno: 20 %\n- Almuerzo: 40 %\n- Merienda: 10 %\n- Cena: 30 %\n')
    if (l.doc?.tipo !== 'objetivos') throw new Error('tipo')
    const p = await prepararObjetivos(l.doc.objetivos, d)
    expect(p.reparto?.map((c) => [c.id, c.porcentaje])).toEqual([
      ['desayuno', 20],
      ['comida', 40],
      ['merienda', 10],
      ['cena', 30],
    ])
    const deshacer = await aplicarObjetivos(p, true, hoy, d)
    expect(await objetivoVigente('2026-12-01', d)).toMatchObject({ kcal: 2300, proteina: 160, origen: 'importado' })
    expect((await leerReparto(d))[1].porcentaje).toBe(40)
    await deshacerObjetivos(deshacer, d)
    expect(await objetivoVigente('2026-12-01', d)).toMatchObject({ kcal: 2200, origen: 'manual' })
    expect(await leerReparto(d)).toEqual(REPARTO_DEFECTO)
  })

  it('un reparto con otras comidas no se aplica y avisa', async () => {
    const p = await prepararObjetivos({ kcal: 2000, proteina: 150, grasa: 60, carbohidratos: 215, reparto: [{ nombre: 'Desayuno', porcentaje: 50 }, { nombre: 'Recena', porcentaje: 50 }] }, d)
    expect(p.reparto).toBeUndefined()
    expect(p.avisos.join(' ')).toMatch(/no coincide con tus comidas/)
  })
})

describe('Importar alimentos (IMP-03)', () => {
  it('crea los válidos, salta los incompletos y se deshace', async () => {
    const l = leerMd('---\ntipo: alimentos\n---\n# Pan de espelta X\n- kcal: 250\n- grasas: 3,5\n- carbohidratos: 45\n- proteinas: 10\n- codigo_barras: 8400000000017\n# Sin energía\n- proteinas: 3\n')
    if (l.doc?.tipo !== 'alimentos') throw new Error('tipo')
    const hechos = await importarAlimentos(l.doc.alimentos, d)
    expect(hechos).toHaveLength(1)
    const a = (await d.alimentos.get(hechos[0].id))!
    expect(a).toMatchObject({ nombre: 'Pan de espelta X', fuente: 'propio', codigoBarras: '8400000000017' })
    await deshacerAlimentos(hechos, d)
    expect((await d.alimentos.get(hechos[0].id))!.oculto).toBe(true)
  })
})
