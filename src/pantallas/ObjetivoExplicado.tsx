/** Objetivo con su "¿por qué?" (P-26, parte de objetivo). */
import { formatoNumero } from '../core/nutricion'
import { objetivoComida } from '../core/objetivos'
import { desglose, FUENTES_CALCULO, type ObjetivoCalculado, type Perfil } from '../core/plan'

export default function ObjetivoExplicado({
  perfil,
  calc,
  personalizado,
}: {
  perfil: Perfil
  calc: ObjetivoCalculado
  /** Si el usuario ajustó el objetivo a mano, se muestran sus valores en lugar del cálculo. */
  personalizado?: { kcal: number; proteina: number; grasa: number; carbohidratos: number }
}) {
  const m = personalizado ?? calc.macros
  return (
    <>
      <section className="tarjeta objetivo-principal">
        <p className="sub">{personalizado ? 'Tu objetivo (ajustado a mano)' : 'Tu objetivo diario'}</p>
        <div className="grande">{formatoNumero(m.kcal)} kcal</div>
        <div className="macros">
          <div>
            {formatoNumero(m.proteina)} g<span>Proteínas</span>
          </div>
          <div>
            {formatoNumero(m.carbohidratos)} g<span>Carbohidratos</span>
          </div>
          <div>
            {formatoNumero(m.grasa)} g<span>Grasas</span>
          </div>
        </div>
        {!personalizado && calc.semanasHastaObjetivo && perfil.pesoObjetivoKg && (
          <p className="sub centrado">
            A {formatoNumero(calc.kgPorSemana, 2)} kg por semana llegarías a {formatoNumero(perfil.pesoObjetivoKg, 1)} kg en unas{' '}
            {calc.semanasHastaObjetivo} semanas (estimación; se ajustará con tu peso real).
          </p>
        )}
      </section>

      {calc.avisos.length > 0 && (
        <section className="tarjeta">
          {calc.avisos.map((a, i) => (
            <p key={i} className="aviso">
              {a}
            </p>
          ))}
        </section>
      )}

      <section className="tarjeta">
        <h2>¿Por qué este objetivo?</h2>
        {personalizado && <p className="sub">Este es el cálculo automático; has fijado otros valores a mano.</p>}
        {desglose(perfil, calc).map((l) => (
          <div className="fila fila-desglose" key={l.concepto}>
            <div>
              <div>{l.concepto}</div>
              {l.detalle && <div className="sub">{l.detalle}</div>}
            </div>
            <strong>{l.valor}</strong>
          </div>
        ))}
        <p className="pie">{FUENTES_CALCULO}</p>
      </section>

      <section className="tarjeta">
        <h2>Reparto por comidas</h2>
        {calc.reparto.map((c) => {
          const o = objetivoComida(m, c.porcentaje)
          return (
            <div className="fila" key={c.id}>
              <span>
                {c.nombre} <span className="sub">· {c.porcentaje} %</span>
              </span>
              <span className="sub">
                {formatoNumero(o.kcal)} kcal · P {formatoNumero(o.proteina)} · C {formatoNumero(o.carbohidratos)} · G {formatoNumero(o.grasa)}
              </span>
            </div>
          )
        })}
        <p className="pie">Podrás cambiar las comidas y el reparto en Personalizar.</p>
      </section>

      <p className="pie">Esta app no sustituye el consejo de un profesional sanitario.</p>
    </>
  )
}
