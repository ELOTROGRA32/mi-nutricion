/** Objetivo vigente + perfil (P-26 objetivo y P-34): ver el porqué, editar datos y ajustar a mano. */
import { useCallback, useEffect, useState } from 'react'
import { formatoNumero, kcalCalculadas } from '../core/nutricion'
import { calcularObjetivo, OPCIONES_ACTIVIDAD, type Perfil } from '../core/plan'
import type { Objetivo } from '../db/db'
import type { ConfigReasignacion } from '../core/reasignacion'
import { fechaISO, guardarObjetivoManual, guardarPerfil, guardarReasignacion, historialObjetivos, leerReasignacion, objetivoVigente } from '../db/perfil'
import { HojaInferior, useAvisos } from '../ui/componentes'
import { CampoNumero, Casilla, Segmentado } from '../ui/formulario'
import ObjetivoExplicado from './ObjetivoExplicado'
import { guardarFactor, leerFactor } from '../db/entreno'
import Onboarding from './Onboarding'
import { TarjetaFases } from './Fases'

const TIPO = { perder: 'Perder grasa', mantener: 'Mantener', ganar: 'Ganar músculo' }

export default function MiObjetivo({ perfil, alCambiarPerfil }: { perfil: Perfil; alCambiarPerfil: (p: Perfil) => void }) {
  const { avisar } = useAvisos()
  const [obj, setObj] = useState<Objetivo>()
  const [versiones, setVersiones] = useState(0)
  const [editando, setEditando] = useState(false)
  const [manual, setManual] = useState(false)
  const [reasig, setReasig] = useState<ConfigReasignacion>()
  const [factor, setFactor] = useState<number>()

  const recargar = useCallback(async () => {
    setObj(await objetivoVigente())
    setVersiones((await historialObjetivos()).length)
    setReasig(await leerReasignacion())
    setFactor(await leerFactor())
  }, [])

  useEffect(() => {
    recargar()
  }, [recargar, perfil])

  if (editando) {
    return (
      <Onboarding
        inicial={perfil}
        modo="editar"
        alCancelar={() => setEditando(false)}
        alTerminar={(p) => {
          setEditando(false)
          alCambiarPerfil(p)
          avisar('Objetivo recalculado con tus nuevos datos')
        }}
      />
    )
  }

  const calc = calcularObjetivo(perfil)
  const actividad = OPCIONES_ACTIVIDAD[perfil.modoEntreno].find((o) => o.id === perfil.nivelActividad)

  return (
    <>
      <ObjetivoExplicado perfil={perfil} calc={calc} personalizado={obj?.personalizado ? obj : undefined} />
      <TarjetaFases hoy={fechaISO()} alCambiarPerfil={alCambiarPerfil} />

      {reasig && (
        <section className="tarjeta">
          <h2>Reasignar lo que sobre o falte</h2>
          <Casilla
            marcada={reasig.activa}
            alCambiar={async (activa) => {
              const c = { ...reasig, activa }
              setReasig(c)
              await guardarReasignacion(c)
            }}
          >
            Cuando termines una comida, lo que te sobre (o te pases) se reparte entre las comidas que quedan. Una comida se da por terminada al registrar en una posterior o al pasar su hora.
          </Casilla>
          {reasig.activa && (
            <Segmentado
              opciones={[
                { id: 'proporcional', texto: 'Repartir entre las que quedan' },
                { id: 'siguiente', texto: 'Todo a la siguiente' },
              ]}
              valor={reasig.modo}
              alCambiar={async (modo) => {
                const c = { ...reasig, modo }
                setReasig(c)
                await guardarReasignacion(c)
              }}
            />
          )}
          <p className="pie">Lo verás en la pantalla «Hoy»: cada comida mostrará su objetivo ajustado.</p>
        </section>
      )}

      {factor !== undefined && (
        <section className="tarjeta">
          <h2>Entrenamiento</h2>
          {perfil.modoEntreno === 'entreno' ? (
            <>
              <p className="sub">Modo «según entrenamiento»: las kcal de cada entreno se suman a tu objetivo de ese día (en carbohidratos). La estimación que propone la app cuenta solo este porcentaje del gasto calculado; siempre puedes escribir tus kcal a mano.</p>
              <Segmentado
                opciones={[0.5, 0.6, 0.75, 0.9, 1].map((f) => ({ id: String(f), texto: `${Math.round(f * 100)} %` }))}
                valor={String(factor)}
                alCambiar={async (v) => {
                  setFactor(Number(v))
                  await guardarFactor(Number(v))
                  avisar(`Las próximas estimaciones contarán el ${Math.round(Number(v) * 100)} % del gasto`)
                }}
              />
              <p className="pie">75 % por defecto: los cálculos de gasto suelen pasarse, así que se cuenta de menos para no romper el déficit. Solo afecta a los entrenos que añadas a partir de ahora.</p>
            </>
          ) : (
            <p className="sub">Modo «fijo»: tu nivel de actividad ya incluye tu ejercicio habitual, así que los entrenos que registres no cambian el objetivo. Puedes cambiar al modo «según entrenamiento» en «Editar mis datos y recalcular».</p>
          )}
        </section>
      )}

      <section className="tarjeta">
        <h2>Tus datos</h2>
        <div className="fila"><span>Edad · altura · peso</span><span>{calc.edad} años · {perfil.alturaCm} cm · {formatoNumero(perfil.pesoKg, 1)} kg</span></div>
        <div className="fila"><span>Actividad</span><span>{actividad?.titulo} ({perfil.modoEntreno === 'entreno' ? 'según entrenamiento' : 'fijo'})</span></div>
        <div className="fila"><span>Objetivo</span><span>{TIPO[perfil.tipo]}{perfil.tipo !== 'mantener' ? ` · ${formatoNumero(perfil.ritmoPctSemana, 2)} %/sem` : ''}</span></div>
        <button className="boton" onClick={() => setEditando(true)}>Editar mis datos y recalcular</button>
        <button className="boton boton-secundario" onClick={() => setManual(true)}>Ajustar el objetivo a mano</button>
        {obj?.personalizado && (
          <button
            className="enlace"
            onClick={async () => {
              await guardarPerfil(perfil)
              await recargar()
              avisar('Vuelves al objetivo calculado')
            }}
          >
            Volver al objetivo calculado
          </button>
        )}
        <p className="pie">
          Objetivo vigente desde {obj?.vigenteDesde ?? '—'} · {versiones} {versiones === 1 ? 'versión' : 'versiones'} guardadas
        </p>
      </section>

      <AjusteManual
        abierta={manual}
        inicial={obj ?? { kcal: calc.macros.kcal, proteina: calc.macros.proteina, grasa: calc.macros.grasa, carbohidratos: calc.macros.carbohidratos }}
        alCerrar={() => setManual(false)}
        alGuardar={async (v) => {
          await guardarObjetivoManual(v)
          setManual(false)
          await recargar()
          avisar('Objetivo ajustado a mano')
        }}
      />
    </>
  )
}

function AjusteManual({
  abierta,
  inicial,
  alCerrar,
  alGuardar,
}: {
  abierta: boolean
  inicial: { kcal: number; proteina: number; grasa: number; carbohidratos: number }
  alCerrar: () => void
  alGuardar: (v: { kcal: number; proteina: number; grasa: number; carbohidratos: number }) => void
}) {
  const [kcal, setKcal] = useState<number | undefined>(Math.round(inicial.kcal))
  const [proteina, setProteina] = useState<number | undefined>(Math.round(inicial.proteina))
  const [grasa, setGrasa] = useState<number | undefined>(Math.round(inicial.grasa))
  const carbohidratos = kcal && proteina !== undefined && grasa !== undefined ? Math.max(0, (kcal - proteina * 4 - grasa * 9) / 4) : undefined
  const valido = kcal !== undefined && kcal >= 800 && kcal <= 6000 && proteina !== undefined && grasa !== undefined && carbohidratos !== undefined
  const descuadre =
    valido && Math.abs(kcalCalculadas({ proteina: proteina!, grasa: grasa!, carbohidratosDisponibles: carbohidratos! }) - kcal!) > kcal! * 0.02

  return (
    <HojaInferior abierta={abierta} titulo="Ajustar el objetivo a mano" alCerrar={alCerrar}>
      <CampoNumero etiqueta="Calorías" unidad="kcal" valor={kcal} alCambiar={setKcal} error={kcal !== undefined && (kcal < 800 || kcal > 6000) ? 'Entre 800 y 6000 kcal' : undefined} />
      <CampoNumero etiqueta="Proteínas" unidad="g" valor={proteina} alCambiar={setProteina} />
      <CampoNumero etiqueta="Grasas" unidad="g" valor={grasa} alCambiar={setGrasa} />
      <div className="fila">
        <span>Carbohidratos (el resto)</span>
        <strong>{carbohidratos !== undefined ? `${formatoNumero(carbohidratos)} g` : '—'}</strong>
      </div>
      {descuadre && <p className="aviso">La proteína y la grasa superan las calorías; los carbohidratos quedan en 0.</p>}
      <button className="boton" disabled={!valido} onClick={() => alGuardar({ kcal: kcal!, proteina: proteina!, grasa: grasa!, carbohidratos: carbohidratos! })}>
        Guardar
      </button>
    </HojaInferior>
  )
}
