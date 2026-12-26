import type { ReactNode } from 'react'
import { t } from '../lib/idioma/idioma'
import { CLASES_AYUDA, CLASES_ETIQUETA, type MensajesCampo, type TamanoCampo } from './estilosCampo'
import { MensajeCampo } from './MensajeCampo'

export interface PropsMarcoCampo extends MensajesCampo {
  /** id del control. */
  id: string
  etiqueta: string
  /** Sin esto, la etiqueta dice «(opcional)». */
  obligatorio?: boolean
  /** No dice «(opcional)»: la pantalla ya explica qué pasa si se deja vacío. */
  sinOpcional?: boolean
  tamano?: TamanoCampo
  /** A la derecha de la etiqueta («Ayer 388»). */
  derecha?: ReactNode
  /** Debajo de los mensajes («Usar 388, como ayer»): el error queda pegado a su campo. */
  despues?: ReactNode
  children: ReactNode
}

/**
 * Lo que rodea a un control: etiqueta arriba, ayuda, el control y sus mensajes. El control lleva
 * `id`, `clasesCampo()` y `aria-describedby={describirCampo(id, …)}`.
 */
export function MarcoCampo({ id, etiqueta, obligatorio, sinOpcional, tamano = 'captura', derecha, despues, ayuda, errores = [], avisos = [], children }: PropsMarcoCampo) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className={CLASES_ETIQUETA[tamano]}>
          {etiqueta}
          {obligatorio || sinOpcional ? null : <span className="font-normal text-tinta-2">{` ${t('(opcional)')}`}</span>}
        </label>
        {derecha}
      </div>
      {ayuda ? (
        <p id={`${id}-ayuda`} className={CLASES_AYUDA[tamano]}>
          {ayuda}
        </p>
      ) : null}
      {children}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} tamano={tamano} />
      <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} tamano={tamano} />
      {despues}
    </div>
  )
}
