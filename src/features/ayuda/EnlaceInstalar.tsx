import { EnlaceBoton } from '../../components/Boton'
import { t } from '../../lib/idioma/idioma'
import { useInstalacion } from '../../lib/instalar'

/** Lleva a los pasos para instalar. No sale si la app ya está instalada. */
export function EnlaceInstalar() {
  const { modo } = useInstalacion()
  if (modo === 'instalada') return null
  return (
    <EnlaceBoton to="/instalar" variante="enlace" className="self-start">
      {t('Instalar la app')}
    </EnlaceBoton>
  )
}
