import type { ReactNode } from 'react'
import { m, t } from '../lib/idioma/idioma'
import { Icono, type NombreIcono } from './Icono'
import type { TamanoCampo } from './estilosCampo'

export type TipoAviso = 'error' | 'atencion' | 'exito' | 'info'

/** El color nunca va solo: cada tipo lleva su ícono y una palabra para el lector de pantalla. */
const ESTILOS: Record<TipoAviso, { icono: NombreIcono; palabra: string; borde: string; texto: string }> = {
  error: { icono: 'error', palabra: m('Error'), borde: 'border-error', texto: 'text-error' },
  // Sin yema: el amarillo es solo del botón principal (docs/05 §3).
  atencion: { icono: 'alertas', palabra: m('Atención'), borde: 'border-tinta', texto: 'text-tinta' },
  exito: { icono: 'completo', palabra: m('Listo'), borde: 'border-exito', texto: 'text-exito' },
  info: { icono: 'informacion', palabra: m('Información'), borde: 'border-noche', texto: 'text-noche' },
}

interface Props {
  tipo: TipoAviso
  /** Lo más importante, en una frase corta. Va en el color del tipo. */
  titulo?: ReactNode
  /** Explicación o qué hacer. Va en tinta. */
  children?: ReactNode
  /** Un botón o enlace (secundario o `enlace`: el amarillo es de la pantalla). */
  accion?: ReactNode
  /** Si se indica, aparece el botón para cerrarlo. */
  onCerrar?: () => void
  /**
   * El lector de pantalla lo lee solo al aparecer (por omisión, los errores y los éxitos). Ponlo en
   * `false` si ya estaba en la pantalla al abrirla.
   */
  anunciar?: boolean
  /** Otro ícono, por ejemplo `sinSenal`. */
  icono?: NombreIcono
  tamano?: TamanoCampo
  id?: string
  className?: string
}

/**
 * Mensaje de la pantalla o del formulario: error, atención, éxito o información. El margen y el ícono no crecen
 * con la letra: a 200 % en 320 px, ese lugar es para las palabras.
 */
export function Aviso({ tipo, titulo, children, accion, onCerrar, anunciar, icono, tamano = 'normal', id, className = '' }: Props) {
  const e = ESTILOS[tipo]
  const anuncia = anunciar ?? (tipo === 'error' || tipo === 'exito')
  return (
    <div
      id={id}
      role={anuncia ? (tipo === 'error' ? 'alert' : 'status') : undefined}
      className={`flex items-start gap-[min(0.625rem,10px)] border-2 bg-costal p-[min(0.75rem,12px)] leading-snug text-tinta ${tamano === 'captura' ? 'text-lg' : 'text-base'} ${e.borde} ${className}`.trim()}
    >
      <Icono nombre={icono ?? e.icono} className={`size-[min(1.5rem,28px)] shrink-0 ${e.texto}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
        <span className="sr-only">{`${t(e.palabra)}: `}</span>
        {titulo ? <p className={`font-bold ${e.texto}`}>{titulo}</p> : null}
        {children ? <div>{children}</div> : null}
        {accion ? <div className="flex flex-wrap gap-x-4 gap-y-2">{accion}</div> : null}
      </div>
      {onCerrar ? (
        <button
          type="button"
          onClick={onCerrar}
          className="-m-[min(0.75rem,12px)] inline-flex size-[min(3rem,48px)] shrink-0 items-center justify-center text-tinta focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta"
        >
          <Icono nombre="cerrar" className="size-6" />
          <span className="sr-only">{t('Cerrar aviso')}</span>
        </button>
      ) : null}
    </div>
  )
}
