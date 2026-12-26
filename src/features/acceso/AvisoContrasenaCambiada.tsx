import { useLocation, useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { t } from '../../lib/idioma/idioma'

/**
 * «Tu contraseña cambió», arriba de la pantalla a la que se regresa después del cambio voluntario. Viaja
 * en el `state` de la ruta: al ir a otra pantalla ya no está. En el portal habla de «usted».
 */
export function AvisoContrasenaCambiada({ usted = false }: { usted?: boolean }) {
  const { pathname, search, state } = useLocation()
  const navegar = useNavigate()
  if ((state as { contrasenaCambiada?: unknown } | null)?.contrasenaCambiada !== true) return null
  return (
    <Aviso
      tipo="exito"
      titulo={usted ? t('Su contraseña cambió') : 'Tu contraseña cambió'}
      className="mb-5"
      onCerrar={() => void navegar({ pathname, search }, { replace: true, state: null, preventScrollReset: true })}
    >
      {usted ? t('Úsela la próxima vez que entre.') : 'Úsala la próxima vez que entres.'}
    </Aviso>
  )
}
