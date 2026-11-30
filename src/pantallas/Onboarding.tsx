/**
 * Onboarding (P-01, CONF-01): datos → actividad → objetivo → seguridad → resultado explicado.
 * También se usa para editar el perfil (modo "editar").
 */
import { useMemo, useState } from 'react'
import { formatoNumero } from '../core/nutricion'
import type { ModoEntreno, PresetMacros, Sexo, TipoObjetivo } from '../core/objetivos'
import { calcularObjetivo, OPCIONES_ACTIVIDAD, validarPerfil, type Perfil } from '../core/plan'
import { guardarPerfil } from '../db/perfil'
import { Campo, CampoNumero, Casilla, OpcionesTarjeta, Segmentado } from '../ui/formulario'
import { RestaurarCopia } from './Ajustes'
import ObjetivoExplicado from './ObjetivoExplicado'

const PASOS = ['Tus datos', 'Actividad', 'Objetivo', 'Seguridad', 'Resultado'] as const

const RITMO = {
  perder: { min: 0.25, max: 1, paso: 0.05, defecto: 0.5 },
  ganar: { min: 0.1, max: 0.5, paso: 0.05, defecto: 0.25 },
}

type Borrador = Partial<Perfil> & { seguridad: Perfil['seguridad'] }

const VACIO: Borrador = {
  modoEntreno: 'entreno', // decisión del usuario: «según entrenamiento» por defecto
  tipo: 'perder',
  ritmoPctSemana: RITMO.perder.defecto,
  preset: 'equilibrado',
  seguridad: { embarazo: false, lactancia: false, tca: false },
}

export default function Onboarding({
  inicial,
  modo = 'nuevo',
  alTerminar,
  alCancelar,
}: {
  inicial?: Perfil
  modo?: 'nuevo' | 'editar'
  alTerminar: (p: Perfil) => void
  alCancelar?: () => void
}) {
  const [paso, setPaso] = useState(modo === 'nuevo' ? -1 : 0)
  const [p, setP] = useState<Borrador>(inicial ?? VACIO)
  const [verGrasa, setVerGrasa] = useState(inicial?.grasaPct !== undefined)
  const [guardando, setGuardando] = useState(false)
  const errores = useMemo(() => validarPerfil(p), [p])
  const cambiar = (c: Partial<Borrador>) => setP((x) => ({ ...x, ...c }))

  const camposPaso: Record<number, (keyof Perfil)[]> = {
    0: ['sexo', 'fechaNacimiento', 'alturaCm', 'pesoKg', 'grasaPct'],
    1: ['nivelActividad'],
    2: ['pesoObjetivoKg'],
  }
  const pasoValido = (n: number) => {
    if (n === 1 && !p.nivelActividad) return false
    return !(camposPaso[n] ?? []).some((c) => errores[c])
  }

  const perfilCompleto = Object.keys(errores).length === 0 && p.nivelActividad ? (p as Perfil) : undefined
  const calc = useMemo(() => (perfilCompleto && paso === 4 ? calcularObjetivo(perfilCompleto) : undefined), [perfilCompleto, paso])

  if (paso === -1) {
    return (
      <main className="pantalla">
        <header className="cabecera">
          <img src="./pwa-192x192.png" alt="" />
          <div>
            <h1>Mi Nutrición</h1>
            <p className="sub">Vamos a calcular tu objetivo</p>
          </div>
        </header>
        <section className="tarjeta">
          <p>Te haré unas preguntas sobre ti, tu actividad y tu objetivo. Con ellas calcularé tus calorías y macros, y te explicaré de dónde sale cada número.</p>
          <p className="sub">Tus datos se guardan solo en este iPhone. Podrás cambiarlos cuando quieras.</p>
          <button className="boton" onClick={() => setPaso(0)}>
            Empezar
          </button>
        </section>
        <section className="tarjeta">
          <p className="sub">¿Vienes de otro móvil o reinstalaste la app?</p>
          <RestaurarCopia texto="Restaurar una copia de seguridad" alImportado={() => window.location.reload()} />
        </section>
      </main>
    )
  }

  const siguiente = async () => {
    if (paso < 4) return setPaso(paso + 1)
    if (!perfilCompleto) return
    setGuardando(true)
    await guardarPerfil(perfilCompleto)
    alTerminar(perfilCompleto)
  }

  const ritmo = p.tipo === 'ganar' ? RITMO.ganar : RITMO.perder
  const kgSemana = p.pesoKg && p.ritmoPctSemana ? (p.ritmoPctSemana / 100) * p.pesoKg : undefined

  return (
    <main className="pantalla">
      <header className="pasos-cabecera">
        <button className="enlace" onClick={() => (paso === 0 ? alCancelar?.() ?? setPaso(-1) : setPaso(paso - 1))}>
          ‹ {paso === 0 && modo === 'editar' ? 'Cancelar' : 'Atrás'}
        </button>
        <span className="sub">
          {paso + 1} / {PASOS.length} · {PASOS[paso]}
        </span>
      </header>
      <div className="pasos-barra">
        {PASOS.map((_, i) => (
          <span key={i} className={i <= paso ? 'hecho' : ''} />
        ))}
      </div>

      {paso === 0 && (
        <section className="tarjeta">
          <h2>Tus datos</h2>
          <Campo grupo etiqueta="Sexo biológico" ayuda="Lo usa la ecuación del metabolismo basal">
            <Segmentado<Sexo>
              opciones={[
                { id: 'H', texto: 'Hombre' },
                { id: 'M', texto: 'Mujer' },
              ]}
              valor={p.sexo}
              alCambiar={(sexo) => cambiar({ sexo })}
            />
          </Campo>
          <Campo etiqueta="Fecha de nacimiento" error={p.fechaNacimiento ? errores.fechaNacimiento : undefined}>
            <input
              className="campo"
              type="date"
              value={p.fechaNacimiento ?? ''}
              onChange={(e) => cambiar({ fechaNacimiento: e.target.value || undefined })}
            />
          </Campo>
          <CampoNumero etiqueta="Altura" unidad="cm" valor={p.alturaCm} alCambiar={(alturaCm) => cambiar({ alturaCm })} error={p.alturaCm !== undefined ? errores.alturaCm : undefined} />
          <CampoNumero etiqueta="Peso actual" unidad="kg" valor={p.pesoKg} alCambiar={(pesoKg) => cambiar({ pesoKg })} error={p.pesoKg !== undefined ? errores.pesoKg : undefined} />
          {verGrasa ? (
            <CampoNumero
              etiqueta="% de grasa corporal (opcional)"
              unidad="%"
              valor={p.grasaPct}
              alCambiar={(grasaPct) => cambiar({ grasaPct })}
              error={p.grasaPct !== undefined ? errores.grasaPct : undefined}
              ayuda="Solo si es fiable (DEXA o una báscula de calidad). Si lo dejas vacío se usa Mifflin-St Jeor."
            />
          ) : (
            <button className="enlace" onClick={() => setVerGrasa(true)}>
              + Conozco mi % de grasa
            </button>
          )}
        </section>
      )}

      {paso === 1 && (
        <section className="tarjeta">
          <h2>Actividad</h2>
          <Campo grupo etiqueta="¿Cómo quieres que cuente el entrenamiento?">
            <OpcionesTarjeta<ModoEntreno>
              opciones={[
                {
                  id: 'entreno',
                  titulo: 'Según entrenamiento',
                  extra: 'recomendado',
                  descripcion: 'Tu objetivo base no incluye el ejercicio; los días que entrenes, sube.',
                },
                { id: 'fijo', titulo: 'Fijo', descripcion: 'El mismo objetivo todos los días, contando tu ejercicio habitual.' },
              ]}
              valor={p.modoEntreno}
              alCambiar={(modoEntreno) => cambiar({ modoEntreno, nivelActividad: undefined })}
            />
          </Campo>
          <Campo grupo etiqueta={p.modoEntreno === 'entreno' ? 'Tu día a día, sin contar el ejercicio' : 'Tu nivel de actividad, contando el ejercicio'}>
            <OpcionesTarjeta
              opciones={OPCIONES_ACTIVIDAD[p.modoEntreno ?? 'entreno'].map((o) => ({
                id: o.id as Perfil['nivelActividad'],
                titulo: o.titulo,
                descripcion: o.descripcion,
              }))}
              valor={p.nivelActividad}
              alCambiar={(nivelActividad) => cambiar({ nivelActividad })}
            />
          </Campo>
        </section>
      )}

      {paso === 2 && (
        <section className="tarjeta">
          <h2>Objetivo</h2>
          <Segmentado<TipoObjetivo>
            opciones={[
              { id: 'perder', texto: 'Perder grasa' },
              { id: 'mantener', texto: 'Mantener' },
              { id: 'ganar', texto: 'Ganar músculo' },
            ]}
            valor={p.tipo}
            alCambiar={(tipo) =>
              cambiar({ tipo, ritmoPctSemana: tipo === 'ganar' ? RITMO.ganar.defecto : RITMO.perder.defecto, pesoObjetivoKg: undefined })
            }
          />
          {p.tipo !== 'mantener' && (
            <Campo
              etiqueta={`Ritmo: ${formatoNumero(p.ritmoPctSemana ?? 0, 2)} % del peso por semana${kgSemana ? ` ≈ ${formatoNumero(kgSemana, 2)} kg` : ''}`}
              ayuda={p.tipo === 'perder' ? 'Recomendado entre 0,5 % y 1 % para conservar músculo.' : 'Un superávit moderado limita la ganancia de grasa.'}
            >
              <input
                className="deslizador"
                type="range"
                min={ritmo.min}
                max={ritmo.max}
                step={ritmo.paso}
                value={p.ritmoPctSemana}
                onChange={(e) => cambiar({ ritmoPctSemana: Number(e.target.value) })}
              />
            </Campo>
          )}
          {p.tipo !== 'mantener' && (
            <CampoNumero
              etiqueta="Peso objetivo (opcional)"
              unidad="kg"
              valor={p.pesoObjetivoKg}
              alCambiar={(pesoObjetivoKg) => cambiar({ pesoObjetivoKg })}
              error={p.pesoObjetivoKg !== undefined ? errores.pesoObjetivoKg : undefined}
            />
          )}
          <Campo grupo etiqueta="Reparto de macros">
            <OpcionesTarjeta<PresetMacros>
              opciones={[
                { id: 'equilibrado', titulo: 'Equilibrado', descripcion: 'Proteína 1,6 g/kg · grasa 30 % · resto carbohidratos' },
                { id: 'alto_proteina', titulo: 'Alto en proteína', descripcion: 'Proteína 2,2 g/kg · grasa 30 %' },
                { id: 'bajo_carbohidratos', titulo: 'Bajo en carbohidratos', descripcion: 'Proteína 2,0 g/kg · grasa 35 %' },
              ]}
              valor={p.preset}
              alCambiar={(preset) => cambiar({ preset })}
            />
          </Campo>
        </section>
      )}

      {paso === 3 && (
        <section className="tarjeta">
          <h2>Seguridad</h2>
          <p className="sub">Si alguna se cumple, no se calculará un déficit y te recomendaremos consultar a un profesional.</p>
          <Casilla marcada={p.seguridad.embarazo} alCambiar={(v) => cambiar({ seguridad: { ...p.seguridad, embarazo: v } })}>
            Estoy embarazada
          </Casilla>
          <Casilla marcada={p.seguridad.lactancia} alCambiar={(v) => cambiar({ seguridad: { ...p.seguridad, lactancia: v } })}>
            Estoy en periodo de lactancia
          </Casilla>
          <Casilla marcada={p.seguridad.tca} alCambiar={(v) => cambiar({ seguridad: { ...p.seguridad, tca: v } })}>
            Tengo o he tenido un trastorno de la conducta alimentaria
          </Casilla>
        </section>
      )}

      {paso === 4 && perfilCompleto && calc && <ObjetivoExplicado perfil={perfilCompleto} calc={calc} />}

      <button className="boton boton-fijo" disabled={!pasoValido(paso) || guardando || (paso === 4 && !perfilCompleto)} onClick={siguiente}>
        {paso < 4 ? 'Siguiente' : modo === 'editar' ? 'Guardar y recalcular' : 'Empezar a usar la app'}
      </button>
    </main>
  )
}
