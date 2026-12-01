/** Progreso (P-20) en pestañas: peso y grasa corporal, pasos, calorías y resumen (estadísticas y rachas). */
import { useState } from 'react'
import type { Perfil } from '../core/plan'
import TarjetaNutricionDias from './GraficaNutricion'
import TarjetaPasos from './Pasos'
import { TarjetaEstadisticas, TarjetaRachas } from './Estadisticas'
import { TarjetaGrasa, TarjetaPeso } from './Peso'

type Pestana = 'peso' | 'pasos' | 'calorias' | 'resumen'
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'peso', texto: 'Peso y grasa' },
  { id: 'pasos', texto: 'Pasos' },
  { id: 'calorias', texto: 'Calorías' },
  { id: 'resumen', texto: 'Resumen' },
]

export default function Progreso({ perfil, hoy, alAbrirPerfil }: { perfil: Perfil; hoy: string; alAbrirPerfil: () => void }) {
  const [pestana, setPestana] = useState<Pestana>('peso')
  return (
    <>
      <div className="segmentado pestanas-progreso" role="tablist" aria-label="Progreso">
        {PESTANAS.map((p) => (
          <button key={p.id} role="tab" aria-selected={pestana === p.id} className={pestana === p.id ? 'activa' : ''} onClick={() => setPestana(p.id)}>
            {p.texto}
          </button>
        ))}
      </div>
      {pestana === 'peso' && (
        <>
          <TarjetaPeso hoy={hoy} pesoPerfil={perfil.pesoKg} alAbrirPerfil={alAbrirPerfil} />
          <TarjetaGrasa hoy={hoy} />
        </>
      )}
      {pestana === 'pasos' && <TarjetaPasos hoy={hoy} />}
      {pestana === 'calorias' && <TarjetaNutricionDias hoy={hoy} />}
      {pestana === 'resumen' && (
        <>
          <TarjetaRachas hoy={hoy} />
          <TarjetaEstadisticas hoy={hoy} />
        </>
      )}
    </>
  )
}
