/** Progreso (P-20): peso y tendencia, y resumen de los últimos 7 días. */
import { nombreDiaCorto, sumarDias } from '../core/fechas'
import { formatoNumero } from '../core/nutricion'
import type { Perfil } from '../core/plan'
import { kcalPorDia, useConsulta } from '../db/diario'
import { objetivoVigente } from '../db/perfil'
import { TarjetaPeso } from './Peso'

export default function Progreso({ perfil, hoy, alAbrirPerfil }: { perfil: Perfil; hoy: string; alAbrirPerfil: () => void }) {
  return (
    <>
      <TarjetaPeso hoy={hoy} pesoPerfil={perfil.pesoKg} alAbrirPerfil={alAbrirPerfil} />
      <TarjetaSemana hoy={hoy} />
    </>
  )
}

function TarjetaSemana({ hoy }: { hoy: string }) {
  const desde = sumarDias(hoy, -6)
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(desde, i))
  const kcal = useConsulta(() => kcalPorDia(desde, hoy), [desde, hoy])
  const objetivo = useConsulta(() => objetivoVigente(hoy), [hoy])
  if (!kcal) return null
  const registrados = dias.filter((d) => kcal[d]?.hay)
  const media = registrados.length ? registrados.reduce((s, d) => s + kcal[d].kcal, 0) / registrados.length : undefined
  const enRango = objetivo ? registrados.filter((d) => Math.abs(kcal[d].kcal - objetivo.kcal) <= objetivo.kcal * 0.1).length : 0

  return (
    <section className="tarjeta">
      <h2>Últimos 7 días</h2>
      <div className="semana-puntos" aria-label={`${registrados.length} de 7 días registrados`}>
        {dias.map((d) => {
          const k = kcal[d]
          const enObjetivo = k?.hay && objetivo && Math.abs(k.kcal - objetivo.kcal) <= objetivo.kcal * 0.1
          return (
            <div key={d} className="semana-dia">
              <span className={`semana-marca ${k?.hay ? (enObjetivo ? 'en-rango' : 'registrado') : ''}`} aria-hidden="true">
                {k?.hay ? (enObjetivo ? '✓' : '•') : ''}
              </span>
              <span className="sub">{nombreDiaCorto(d)}</span>
            </div>
          )
        })}
      </div>
      <div className="fila">
        <span>Días registrados</span>
        <strong>{registrados.length} de 7</strong>
      </div>
      <div className="fila">
        <span>Media de kcal (días registrados)</span>
        <strong>
          {media === undefined ? '—' : formatoNumero(media)}
          {objetivo && <span className="sub"> / {formatoNumero(objetivo.kcal)}</span>}
        </strong>
      </div>
      {objetivo && (
        <div className="fila">
          <span>Días en rango (±10 %)</span>
          <strong>{enRango}</strong>
        </div>
      )}
      <p className="pie">✓ en rango · • registrado fuera de rango</p>
    </section>
  )
}
