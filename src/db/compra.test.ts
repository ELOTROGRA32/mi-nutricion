import 'fake-indexeddb/auto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { exportarListaMd, filasCompra, porSeccion, seccionDe, seccionEscrita, sumarCompra, textoCantidad, textoCompartir } from '../core/compra'
import { leerMd } from '../core/importarMd'
import { cargarBaseAlimentos } from './alimentos'
import { anadirSuelto, datosLista, desmarcarTodo, guardarRangoLista, importarLista, leerEstadoLista, marcarElemento, quitarSuelto, restaurarEstadoLista } from './compra'
import { NutricionDB, type Alimento } from './db'
import { actualizarEntrada, anadirEntrada } from './diario'
import { guardarReceta, ingredienteDe } from './recetas'

const d = new NutricionDB(`compra-${Math.random()}`)
beforeAll(async () => {
  await d.open()
  await cargarBaseAlimentos(d)
})
afterAll(async () => {
  await d.delete()
})
beforeEach(async () => {
  await d.entradas.clear()
  await d.ajustes.where('clave').equals('compra').delete()
})

const primero = async (prefijo: string) => (await d.alimentos.where('nombreNormalizado').startsWith(prefijo).first()) as Alimento
const planificar = (a: Alimento, cantidad: number, fecha: string, comidaId = 'comida', unidad: 'g' | 'ml' = 'g') => anadirEntrada({ alimento: a, cantidad, unidad, comidaId, fecha, origen: 'plan', plan: true }, d)
const filas = async (hoy = '2027-03-01') => {
  const l = await datosLista(hoy, d)
  return filasCompra(l.elementos, l.estado.marcas, l.estado.sueltos)
}

describe('Secciones y cantidades', () => {
  it('sección por grupo BEDCA; el pan, a Panadería', () => {
    expect(seccionDe('Frutas y derivados', 'Plátano')).toBe('Frutería')
    expect(seccionDe('Cereales y derivados', 'Pan integral')).toBe('Panadería')
    expect(seccionDe('Cereales y derivados', 'Arroz blanco')).toBe('Despensa')
    expect(seccionDe(undefined, 'Proteína en polvo')).toBe('Otros')
    expect(seccionEscrita('Frutas y verduras')).toBe('Frutería')
    expect(seccionEscrita('Droguería')).toBe('Droguería')
  })
  it('cantidades legibles', () => {
    expect(textoCantidad(1200, 'g')).toBe('1,2 kg')
    expect(textoCantidad(452, 'g')).toBe('450 g')
    expect(textoCantidad(3.4, 'g')).toBe('3 g')
    expect(textoCantidad(1500, 'ml')).toBe('1,5 l')
  })
  it('suma por alimento: ml si todo es ml; si se mezcla, gramos', () => {
    const r = sumarCompra([
      { alimentoId: 'a', nombre: 'Leche', unidad: 'ml', cantidad: 250, gramos: 258 },
      { alimentoId: 'a', nombre: 'Leche', unidad: 'ml', cantidad: 250, gramos: 258 },
      { alimentoId: 'b', nombre: 'Yogur', unidad: 'ml', cantidad: 100, gramos: 105 },
      { alimentoId: 'b', nombre: 'Yogur', unidad: 'g', cantidad: 125, gramos: 125 },
    ])
    expect(r.map((e) => [e.clave, e.cantidad, e.unidad, e.veces])).toEqual([
      ['a', 500, 'ml', 2],
      ['b', 230, 'g', 2],
    ])
  })
})

describe('Lista de la compra (PLA-05)', () => {
  it('2 días con 80 g de arroz → 160 g, en Despensa; solo lo planificado del rango', async () => {
    const arroz = await primero('arroz')
    await planificar(arroz, 80, '2027-03-01')
    await planificar(arroz, 80, '2027-03-02', 'cena')
    await planificar(arroz, 500, '2027-03-20') // fuera del rango
    await anadirEntrada({ alimento: arroz, cantidad: 300, unidad: 'g', comidaId: 'comida', fecha: '2027-03-01', origen: 'busqueda' }, d) // comido
    const l = await datosLista('2027-03-01', d)
    expect([l.desde, l.hasta]).toEqual(['2027-03-01', '2027-03-07'])
    expect(l.elementos).toEqual([{ clave: arroz.id, nombre: arroz.nombre, seccion: 'Despensa', cantidad: 160, unidad: 'g', veces: 2 }])
  })

  it('las recetas se desglosan en sus ingredientes (escalados a lo planificado)', async () => {
    const lentejas = await primero('lenteja')
    const aceite = await primero('aceite de oliva')
    const r = await guardarReceta({ nombre: 'Lentejas guisadas', ingredientes: [ingredienteDe(lentejas, 300, 'g'), ingredienteDe(aceite, 20, 'g')], pesoFinalG: 1200, raciones: 4 }, undefined, d)
    const comoAlimento = (await d.alimentos.get(`receta-${r.id}`)) as Alimento
    await planificar(comoAlimento, 600, '2027-03-02') // media receta
    const f = await filas()
    expect(f.map((x) => [x.nombre, x.cantidad])).toEqual([
      [aceite.nombre, '10 g'],
      [lentejas.nombre, '150 g'],
    ])
  })

  it('se actualiza sola al cambiar el plan y conserva lo marcado; si hace falta más, vuelve con lo que falta', async () => {
    const platano = await primero('platano')
    const e = await planificar(platano, 120, '2027-03-01', 'desayuno')
    await planificar(platano, 120, '2027-03-02', 'desayuno')
    let f = await filas()
    expect(f[0]).toMatchObject({ seccion: 'Frutería', cantidad: '240 g' })
    await marcarElemento(platano.id, 'comprado', 240, d)
    f = await filas()
    expect(f[0].estado).toBe('comprado')
    // Otro plátano planificado: el resto sigue marcado, pero falta lo nuevo.
    await planificar(platano, 120, '2027-03-03', 'merienda')
    f = await filas()
    expect(f[0]).toMatchObject({ cantidad: '360 g', falta: '120 g' })
    expect(f[0].estado).toBeUndefined()
    // Bajar la cantidad no lo desmarca.
    await actualizarEntrada(e.id, { cantidad: 60 }, d)
    await marcarElemento(platano.id, 'comprado', 360, d)
    f = await filas()
    expect(f[0].estado).toBe('comprado')
  })

  it('sueltos: sección automática, marcar, quitar, desmarcar todo (con deshacer)', async () => {
    const s = await anadirSuelto({ nombre: 'Tomate', cantidad: '1 kg' }, d)
    expect(s.seccion).toBe('Frutería')
    const papel = await anadirSuelto({ nombre: 'Papel de cocina', seccion: 'Droguería' }, d)
    await marcarElemento(s.id, 'tengo', undefined, d)
    let f = await filas()
    expect(f.map((x) => [x.nombre, x.estado])).toEqual([
      ['Tomate', 'tengo'],
      ['Papel de cocina', undefined],
    ])
    const antes = await desmarcarTodo(d)
    expect((await filas()).every((x) => !x.estado)).toBe(true)
    await restaurarEstadoLista(antes, d)
    expect((await filas())[0].estado).toBe('tengo')
    await quitarSuelto(papel.id, d)
    f = await filas()
    expect(f).toHaveLength(1)
  })

  it('el rango se guarda', async () => {
    await guardarRangoLista('2027-03-05', '2027-03-06', d)
    expect(await leerEstadoLista(d)).toMatchObject({ desde: '2027-03-05', hasta: '2027-03-06' })
  })
})

describe('Compartir, exportar e importar la lista (IMP-03)', () => {
  it('texto para compartir: solo lo pendiente, por secciones', async () => {
    const t = textoCompartir(
      filasCompra(
        [
          { clave: 'a', nombre: 'Plátano', seccion: 'Frutería', cantidad: 1200, unidad: 'g', veces: 7 },
          { clave: 'b', nombre: 'Pechuga de pollo', seccion: 'Carnicería', cantidad: 1050, unidad: 'g', veces: 7 },
          { clave: 'c', nombre: 'Aceite', seccion: 'Despensa', cantidad: 70, unidad: 'ml', veces: 7 },
        ],
        { c: { estado: 'tengo' } },
        [],
      ),
      'Compra 1–7 mar',
    )
    expect(t).toBe('🛒 Compra 1–7 mar\n\nFrutería:\n☐ Plátano: 1,2 kg\n\nCarnicería:\n☐ Pechuga de pollo: 1,05 kg')
  })

  it('.md de ida y vuelta: secciones, cantidades y [x]', async () => {
    const f = filasCompra([{ clave: 'a', nombre: 'Plátano', seccion: 'Frutería', cantidad: 1200, unidad: 'g', veces: 7 }], { a: { estado: 'comprado', cantidad: 1200 } }, [{ id: 's1', nombre: 'Papel de cocina', seccion: 'Droguería', cantidad: '2 rollos' }])
    const md = exportarListaMd(f, 'Compra semana 1')
    expect(md).toBe('---\ntipo: lista\nnombre: Compra semana 1\n---\n\n## Frutería\n- [x] Plátano: 1,2 kg\n\n## Droguería\n- Papel de cocina: 2 rollos\n')
    const l = leerMd(md)
    if (l.doc?.tipo !== 'lista') throw new Error(l.error)
    expect(l.doc.lista).toEqual([
      { nombre: 'Plátano', cantidad: 1200, unidad: 'g', seccion: 'Frutería', hecho: true },
      { nombre: 'Papel de cocina', nota: '2 rollos', seccion: 'Droguería', hecho: false },
    ])
    expect(porSeccion(f).map((s) => s.seccion)).toEqual(['Frutería', 'Droguería'])
  })

  it('importar la lista del formato (sin sección, la pone la app)', async () => {
    const l = leerMd('---\ntipo: lista\nnombre: Compra\n---\n## Frutería\n- Plátanos: 1200 g\n## Despensa\n- [x] Aceite de oliva virgen extra: 500 ml\n- Copos de avena\nTexto suelto\n')
    if (l.doc?.tipo !== 'lista') throw new Error(l.error)
    const { anadidos, anterior } = await importarLista([...l.doc.lista, { nombre: 'Merluza', hecho: false }], d)
    expect(anadidos).toBe(4)
    const f = await filas()
    expect(f.map((x) => [x.seccion, x.nombre, x.cantidad, x.estado])).toEqual([
      ['Frutería', 'Plátanos', '1200 g', undefined],
      ['Pescadería', 'Merluza', undefined, undefined],
      ['Despensa', 'Aceite de oliva virgen extra', '500 ml', 'comprado'],
      ['Despensa', 'Copos de avena', undefined, undefined],
    ])
    await restaurarEstadoLista(anterior, d)
    expect(await filas()).toEqual([])
  })
})
