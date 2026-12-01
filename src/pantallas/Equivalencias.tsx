/** Memoria de equivalencias (IMP-06, P-12): lo que la app recuerda de tus importaciones, con «Olvidar». */
import { useConsulta } from '../db/diario'
import { listarEquivalencias, olvidarEquivalencia, restaurarEquivalencia } from '../db/equivalencias'
import { useAvisos } from '../ui/componentes'

export function TarjetaEquivalencias() {
  const { avisar } = useAvisos()
  const lista = useConsulta(() => listarEquivalencias(), [])
  if (!lista) return null
  return (
    <section className="tarjeta">
      <h2>Equivalencias recordadas</h2>
      {lista.length === 0 && <p className="sub">Aún no hay. Cuando importes un archivo .md y elijas un alimento para un nombre, la app lo recordará para la próxima vez.</p>}
      {lista.map((e) => (
        <div key={e.clave} className="entrada">
          <div className="entrada-fila">
            <span className="entrada-nombre">
              «{e.nombre}» → {e.alimento ? e.alimento.nombre : <em>alimento que ya no existe</em>}
            </span>
            <button
              className="enlace"
              aria-label={`Olvidar ${e.nombre}`}
              onClick={async () => {
                const quitada = await olvidarEquivalencia(e.clave)
                avisar(`Olvidado: «${e.nombre}»`, quitada ? () => restaurarEquivalencia(e.clave, quitada) : undefined)
              }}
            >
              Olvidar
            </button>
          </div>
        </div>
      ))}
      {lista.length > 0 && <p className="pie">También se usan al registrar por texto o voz.</p>}
    </section>
  )
}
