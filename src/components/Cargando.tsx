import { t } from '../lib/idioma/idioma'
import { Giro } from './Giro'

interface Props {
  texto?: string
  /** Ocupa toda la pantalla (al abrir la app). */
  pantallaCompleta?: boolean
}

export function Cargando({ texto = t('Cargando…'), pantallaCompleta = false }: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 p-8 text-tinta-2 ${pantallaCompleta ? 'min-h-dvh' : ''}`}
    >
      {/* Con «reducir movimiento» el aro queda quieto; el texto dice que está cargando. */}
      <Giro className="size-10 text-noche" />
      <span className="text-base">{texto}</span>
    </div>
  )
}
