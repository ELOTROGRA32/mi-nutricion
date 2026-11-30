/** Crear alimento a partir de la tabla nutricional de la etiqueta (P-11, ALI-05). */
import { useMemo, useState } from 'react'
import { validarEtiqueta, type DatosEtiqueta } from '../core/etiqueta'
import { crearAlimentoPropio } from '../db/alimentos'
import type { Alimento } from '../db/db'
import { useAvisos } from '../ui/componentes'
import { Campo, CampoNumero, Segmentado } from '../ui/formulario'

export default function CrearAlimento({
  codigoBarras,
  nombreInicial,
  alCancelar,
  alGuardar,
}: {
  codigoBarras?: string
  nombreInicial?: string
  alCancelar: () => void
  alGuardar: (a: Alimento) => void
}) {
  const { avisar } = useAvisos()
  const [d, setD] = useState<DatosEtiqueta>({ nombre: nombreInicial ?? '', codigoBarras, base: '100g' })
  const [unidadEnergia, setUnidadEnergia] = useState<'kcal' | 'kj'>('kcal')
  const [intentado, setIntentado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const r = useMemo(() => validarEtiqueta(d), [d])
  const cambiar = (c: Partial<DatosEtiqueta>) => setD((x) => ({ ...x, ...c }))
  const err = (campo: string) => (intentado ? r.errores[campo] : undefined)
  const por = d.base === '100ml' ? '100 ml' : '100 g'

  const guardar = async () => {
    setIntentado(true)
    if (!r.nutrientes) return
    setGuardando(true)
    try {
      const a = await crearAlimentoPropio(d)
      avisar(`Guardado «${a.nombre}» en tus alimentos`)
      alGuardar(a)
    } catch (e) {
      avisar(`No se pudo guardar: ${(e as Error).message}`)
      setGuardando(false)
    }
  }

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={alCancelar}>
          ‹ Cancelar
        </button>
        <span className="sub">Crear alimento</span>
      </header>

      <section className="tarjeta">
        <h2>Producto</h2>
        <Campo etiqueta="Nombre" error={err('nombre')}>
          <input className="campo" value={d.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} placeholder="Ej. Bebida de almendras sin azúcar" />
        </Campo>
        <Campo etiqueta="Marca (opcional)">
          <input className="campo" value={d.marca ?? ''} onChange={(e) => cambiar({ marca: e.target.value || undefined })} />
        </Campo>
        <Campo etiqueta="Código de barras (opcional)" error={err('codigoBarras')}>
          <input
            className="campo"
            inputMode="numeric"
            value={d.codigoBarras ?? ''}
            onChange={(e) => cambiar({ codigoBarras: e.target.value.replace(/\D/g, '') || undefined })}
          />
        </Campo>
      </section>

      <section className="tarjeta">
        <h2>Información nutricional</h2>
        <Campo grupo etiqueta="La etiqueta da los valores por">
          <Segmentado
            opciones={[
              { id: '100g', texto: '100 g' },
              { id: '100ml', texto: '100 ml' },
            ]}
            valor={d.base}
            alCambiar={(base) => cambiar({ base })}
          />
        </Campo>
        <Campo grupo etiqueta="Energía en">
          <Segmentado
            opciones={[
              { id: 'kcal', texto: 'kcal' },
              { id: 'kj', texto: 'kJ' },
            ]}
            valor={unidadEnergia}
            alCambiar={(u) => {
              setUnidadEnergia(u)
              cambiar({ kcal: undefined, kj: undefined })
            }}
          />
        </Campo>
        {unidadEnergia === 'kcal' ? (
          <CampoNumero key="kcal" etiqueta={`Valor energético (por ${por})`} unidad="kcal" valor={d.kcal} alCambiar={(kcal) => cambiar({ kcal })} error={err('kcal')} />
        ) : (
          <CampoNumero
            key="kj"
            etiqueta={`Valor energético (por ${por})`}
            unidad="kJ"
            valor={d.kj}
            alCambiar={(kj) => cambiar({ kj })}
            error={err('kcal')}
            ayuda={d.kj !== undefined ? `≈ ${Math.round(d.kj / 4.184)} kcal` : undefined}
          />
        )}
        <CampoNumero etiqueta="Grasas" unidad="g" valor={d.grasa} alCambiar={(grasa) => cambiar({ grasa })} error={err('grasa')} />
        <CampoNumero etiqueta="  de las cuales saturadas" unidad="g" valor={d.saturadas} alCambiar={(saturadas) => cambiar({ saturadas })} error={err('saturadas')} />
        <CampoNumero etiqueta="Hidratos de carbono" unidad="g" valor={d.carbohidratos} alCambiar={(carbohidratos) => cambiar({ carbohidratos })} error={err('carbohidratos')} />
        <CampoNumero etiqueta="  de los cuales azúcares" unidad="g" valor={d.azucares} alCambiar={(azucares) => cambiar({ azucares })} error={err('azucares')} />
        <CampoNumero etiqueta="Fibra alimentaria" unidad="g" valor={d.fibra} alCambiar={(fibra) => cambiar({ fibra })} error={err('fibra')} />
        <CampoNumero etiqueta="Proteínas" unidad="g" valor={d.proteina} alCambiar={(proteina) => cambiar({ proteina })} error={err('proteina')} />
        <CampoNumero etiqueta="Sal" unidad="g" valor={d.sal} alCambiar={(sal) => cambiar({ sal })} error={err('sal')} />
        {d.base === '100ml' && (
          <CampoNumero
            etiqueta="Densidad (opcional)"
            unidad="g/ml"
            valor={d.densidadGml}
            alCambiar={(densidadGml) => cambiar({ densidadGml })}
            error={err('densidadGml')}
            ayuda="Si no la sabes, déjala vacía (se usa 1 g/ml, como el agua)."
          />
        )}
        <p className="pie">Copia los valores tal cual aparecen en la tabla del envase. Fibra, saturadas, azúcares y sal son opcionales.</p>
      </section>

      {r.avisos.map((a) => (
        <p className="aviso" key={a}>
          {a}
        </p>
      ))}
      {intentado && Object.keys(r.errores).length > 0 && <p className="campo-error">Revisa los campos marcados.</p>}

      <button className="boton boton-fijo" disabled={guardando} onClick={guardar}>
        Guardar y elegir cantidad
      </button>
    </main>
  )
}
