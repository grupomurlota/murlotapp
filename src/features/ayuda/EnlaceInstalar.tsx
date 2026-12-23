import { EnlaceBoton } from '../../components/Boton'
import { useInstalacion } from '../../lib/instalar'

/** Lleva a los pasos para instalar. No sale si la app ya está instalada. */
export function EnlaceInstalar() {
  const { modo } = useInstalacion()
  if (modo === 'instalada') return null
  return (
    <EnlaceBoton to="/instalar" variante="enlace" className="self-start">
      Instalar la app
    </EnlaceBoton>
  )
}
