/** Progreso (P-20) en pestañas: peso y grasa corporal, pasos y calorías. */
import { useState } from 'react'
import type { Perfil } from '../core/plan'
import TarjetaNutricionDias from './GraficaNutricion'
import TarjetaPasos from './Pasos'
import { TarjetaGrasa, TarjetaPeso } from './Peso'

type Pestana = 'peso' | 'pasos' | 'calorias'
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'peso', texto: 'Peso y grasa' },
  { id: 'pasos', texto: 'Pasos' },
  { id: 'calorias', texto: 'Calorías' },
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
    </>
  )
}
