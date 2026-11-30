/** Progreso (P-20): calorías y proteína por día, y peso y tendencia. */
import type { Perfil } from '../core/plan'
import TarjetaNutricionDias from './GraficaNutricion'
import { TarjetaPeso } from './Peso'

export default function Progreso({ perfil, hoy, alAbrirPerfil }: { perfil: Perfil; hoy: string; alAbrirPerfil: () => void }) {
  return (
    <>
      <TarjetaNutricionDias hoy={hoy} />
      <TarjetaPeso hoy={hoy} pesoPerfil={perfil.pesoKg} alAbrirPerfil={alAbrirPerfil} />
    </>
  )
}
