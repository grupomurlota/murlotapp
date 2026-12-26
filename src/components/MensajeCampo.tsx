import { t } from '../lib/idioma/idioma'
import { Icono } from './Icono'
import type { TamanoCampo } from './estilosCampo'

interface Props {
  /** id del elemento (para `aria-describedby` del control). */
  id: string
  tipo: 'error' | 'aviso'
  mensajes: string[]
  tamano?: TamanoCampo
}

/**
 * Mensaje debajo de un campo. El color nunca va solo: ícono y palabra. Para un mensaje de toda la
 * pantalla o del formulario, usa `Aviso`.
 * - Error (rojo, `role="alert"`): impide avanzar o enviar.
 * - Aviso (tinta): pide revisar, pero deja seguir.
 */
export function MensajeCampo({ id, tipo, mensajes, tamano = 'captura' }: Props) {
  if (mensajes.length === 0) return null
  const esError = tipo === 'error'
  return (
    <div
      id={id}
      role={esError ? 'alert' : undefined}
      className={`flex items-start gap-2 leading-snug ${tamano === 'captura' ? 'text-lg' : 'text-base'} ${esError ? 'bg-costal font-semibold text-error' : 'text-tinta'}`}
    >
      <Icono nombre={esError ? 'error' : 'alertas'} className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        {mensajes.map((m, i) => (
          <p key={m}>
            {i > 0 ? null : <span className={esError ? 'sr-only' : 'font-bold'}>{esError ? t('Error:') : t('Revisa:')}</span>} {m}
          </p>
        ))}
      </div>
    </div>
  )
}
