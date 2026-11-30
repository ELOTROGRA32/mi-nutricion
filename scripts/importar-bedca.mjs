#!/usr/bin/env node
/**
 * Importa la Base de Datos Española de Composición de Alimentos (BEDCA) a src/data/bedca.json.
 *
 * - Uso personal y no comercial, citando la fuente (condiciones de uso de BEDCA; decisión D5).
 * - Consulta el mismo servicio XML que usa la web pública (procquery.php).
 * - Respeta el servidor: una petición cada PAUSA_MS y caché local de las respuestas
 *   (scripts/.cache-bedca, no se sube a git), así que solo se descarga una vez.
 *
 * Uso:  node scripts/importar-bedca.mjs            (todo)
 *       node scripts/importar-bedca.mjs --muestra  (solo 10 alimentos, para comprobar)
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const CACHE = join(AQUI, '.cache-bedca')
const SALIDA = join(AQUI, '..', 'src', 'data', 'bedca.json')
const URL_BEDCA = 'https://www.bedca.net/bdpub/procquery.php'
const PAUSA_MS = 700
const MUESTRA = process.argv.includes('--muestra')

mkdirSync(CACHE, { recursive: true })
mkdirSync(dirname(SALIDA), { recursive: true })

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

async function consultar(clave, xml) {
  const archivo = join(CACHE, `${clave}.xml`)
  if (existsSync(archivo)) return readFileSync(archivo, 'utf8')
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await fetch(URL_BEDCA, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: xml,
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const texto = await r.text()
      writeFileSync(archivo, texto)
      await esperar(PAUSA_MS)
      return texto
    } catch (e) {
      console.warn(`  reintento ${intento} (${clave}): ${e.message}`)
      await esperar(PAUSA_MS * 4 * intento)
    }
  }
  throw new Error(`No se pudo descargar ${clave}`)
}

/** Extrae los <food> de la respuesta como objetos campo → texto. */
function filas(xml) {
  const out = []
  for (const m of xml.matchAll(/<food>([\s\S]*?)<\/food>/g)) {
    const fila = {}
    for (const c of m[1].matchAll(/<([a-zA-Z0-9_]+)>([\s\S]*?)<\/\1>/g)) {
      fila[c[1]] = c[2].trim()
    }
    out.push(fila)
  }
  return out
}

/** Extrae los <foodvalue> (componentes de un alimento) como objetos campo → texto. */
function valores(xml) {
  const out = []
  for (const m of xml.matchAll(/<foodvalue>([\s\S]*?)<\/foodvalue>/g)) {
    const fila = {}
    for (const c of m[1].matchAll(/<([a-zA-Z0-9_]+)>([\s\S]*?)<\/\1>/g)) fila[c[1]] = c[2].trim()
    out.push(fila)
  }
  return out
}

const xmlGrupos = `<?xml version="1.0" encoding="utf-8"?><foodquery><type level="3"/><selection><atribute name="fg_id"/><atribute name="fg_ori_name"/></selection><order ordtype="ASC"><atribute3 name="fg_id"/></order></foodquery>`

const xmlListaGrupo = (g) =>
  `<?xml version="1.0" encoding="utf-8"?><foodquery><type level="1"/><selection><atribute name="f_id"/><atribute name="f_ori_name"/><atribute name="edible_portion"/></selection><condition><cond1><atribute1 name="foodgroup_id"/></cond1><relation type="EQUAL"/><cond3>${g}</cond3></condition><condition><cond1><atribute1 name="f_origen"/></cond1><relation type="EQUAL"/><cond3>BEDCA</cond3></condition><order ordtype="ASC"><atribute3 name="f_ori_name"/></order></foodquery>`

const xmlAlimento = (id) =>
  `<?xml version="1.0" encoding="utf-8"?><foodquery><type level="2"/><selection><atribute name="f_id"/><atribute name="f_ori_name"/><atribute name="edible_portion"/><atribute name="c_id"/><atribute name="eur_name"/><atribute name="best_location"/><atribute name="v_unit"/></selection><condition><cond1><atribute1 name="f_id"/></cond1><relation type="EQUAL"/><cond3>${id}</cond3></condition><condition><cond1><atribute1 name="publico"/></cond1><relation type="EQUAL"/><cond3>1</cond3></condition><order ordtype="ASC"><atribute3 name="componentgroup_id"/></order></foodquery>`

/** Códigos EuroFIR de BEDCA → clave en la app y unidad de destino. */
const COMPONENTES = {
  ENERC: { clave: 'energiaKj', unidad: 'kJ' },
  PROT: { clave: 'proteina', unidad: 'g' },
  FAT: { clave: 'grasa', unidad: 'g' },
  FASAT: { clave: 'saturadas', unidad: 'g' },
  FAMS: { clave: 'monoinsaturadas', unidad: 'g', micro: true },
  FAPU: { clave: 'poliinsaturadas', unidad: 'g', micro: true },
  CHO: { clave: 'carbohidratos', unidad: 'g' },
  FIBT: { clave: 'fibra', unidad: 'g' },
  ALC: { clave: 'alcohol', unidad: 'g' },
  WATER: { clave: 'agua', unidad: 'g', micro: true },
  CHORL: { clave: 'colesterol', unidad: 'mg', micro: true },
  NA: { clave: 'sodio', unidad: 'mg' },
  CA: { clave: 'calcio', unidad: 'mg', micro: true },
  FE: { clave: 'hierro', unidad: 'mg', micro: true },
  K: { clave: 'potasio', unidad: 'mg', micro: true },
  MG: { clave: 'magnesio', unidad: 'mg', micro: true },
  ZN: { clave: 'zinc', unidad: 'mg', micro: true },
  P: { clave: 'fosforo', unidad: 'mg', micro: true },
  ID: { clave: 'yodo', unidad: 'ug', micro: true },
  SE: { clave: 'selenio', unidad: 'ug', micro: true },
  VITA: { clave: 'vitaminaA', unidad: 'ug', micro: true },
  VITD: { clave: 'vitaminaD', unidad: 'ug', micro: true },
  VITE: { clave: 'vitaminaE', unidad: 'mg', micro: true },
  VITC: { clave: 'vitaminaC', unidad: 'mg', micro: true },
  VITB6: { clave: 'vitaminaB6', unidad: 'mg', micro: true },
  VITB12: { clave: 'vitaminaB12', unidad: 'ug', micro: true },
  FOL: { clave: 'folato', unidad: 'ug', micro: true },
  THIA: { clave: 'tiamina', unidad: 'mg', micro: true },
  RIBF: { clave: 'riboflavina', unidad: 'mg', micro: true },
  NIAEQ: { clave: 'niacina', unidad: 'mg', micro: true },
}

const FACTOR = { g: 1, mg: 1e-3, ug: 1e-6, µg: 1e-6, kJ: 1, kj: 1 }

function convertir(valor, de, a) {
  if (de === a) return valor
  if (de === 'kJ' || a === 'kJ') return valor // la energía siempre viene en kJ
  const fd = FACTOR[de]
  const fa = FACTOR[a]
  if (fd === undefined || fa === undefined) return undefined
  return (valor * fd) / fa
}

const redondear = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d

function normalizar(nombre) {
  return nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function main() {
  console.log('Grupos de alimentos…')
  const grupos = filas(await consultar('grupos', xmlGrupos))
  const resultado = []
  const avisos = []

  for (const g of grupos) {
    const lista = filas(await consultar(`grupo-${g.fg_id}`, xmlListaGrupo(g.fg_id)))
    if (lista.length === 0) continue
    console.log(`Grupo ${g.fg_id} · ${g.fg_ori_name}: ${lista.length} alimentos`)
    const objetivo = MUESTRA ? lista.slice(0, 1) : lista
    for (const a of objetivo) {
      const comp = valores(await consultar(`alimento-${a.f_id}`, xmlAlimento(a.f_id)))
      const n = {}
      const micros = {}
      for (const c of comp) {
        const def = COMPONENTES[c.eur_name]
        if (!def || c.best_location === '' || c.best_location === undefined) continue
        const v = Number(c.best_location)
        if (!Number.isFinite(v)) continue
        const conv = convertir(v, c.v_unit, def.unidad)
        if (conv === undefined) {
          avisos.push(`${a.f_id} ${c.eur_name}: unidad desconocida ${c.v_unit}`)
          continue
        }
        if (def.micro) micros[def.clave] = redondear(conv)
        else n[def.clave] = redondear(conv)
      }
      if (n.energiaKj === undefined) {
        avisos.push(`${a.f_id} ${a.f_ori_name}: sin energía, se omite`)
        continue
      }
      resultado.push({
        idFuente: a.f_id,
        nombre: a.f_ori_name,
        nombreNormalizado: normalizar(a.f_ori_name),
        grupo: g.fg_ori_name,
        porcionComestible: Number(a.edible_portion) || 1,
        n,
        micros,
      })
    }
    if (MUESTRA && resultado.length >= 10) break
  }

  const datos = {
    fuente: 'BEDCA — Base de Datos Española de Composición de Alimentos (www.bedca.net), AESAN. Uso personal y no comercial.',
    generado: new Date().toISOString(),
    alimentos: resultado,
  }
  writeFileSync(SALIDA, JSON.stringify(datos))
  console.log(`\n${resultado.length} alimentos guardados en src/data/bedca.json`)
  if (avisos.length) {
    writeFileSync(join(CACHE, 'avisos.txt'), avisos.join('\n'))
    console.log(`${avisos.length} avisos (ver scripts/.cache-bedca/avisos.txt)`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
