import { m, t } from '../lib/idioma/idioma'
import { Icono, type NombreIcono } from './Icono'

export type EstadoInsignia = 'pendiente' | 'enviado' | 'alerta' | 'completo' | 'aviso'

/** El color nunca va solo: cada estado lleva ícono y palabra. */
const ESTILOS: Record<EstadoInsignia, { palabra: string; icono: NombreIcono; clases: string }> = {
  // Neutro: pendiente, borrador y por enviar no son un problema (docs/05 §3).
  pendiente: { palabra: m('Pendiente'), icono: 'pendiente', clases: 'text-tinta-2' },
  aviso: { palabra: m('Con aviso'), icono: 'alertas', clases: 'text-tinta' },
  enviado: { palabra: m('Enviado'), icono: 'palomita', clases: 'text-exito' },
  completo: { palabra: m('Completo'), icono: 'completo', clases: 'text-exito' },
  alerta: { palabra: m('Alerta'), icono: 'alertas', clases: 'text-error' },
}

interface Props {
  estado: EstadoInsignia
  /** Cambia la palabra (por ejemplo "3 pendientes"); el color se conserva. */
  texto?: string
  /** Otro ícono (por ejemplo `sinSenal`). */
  icono?: NombreIcono
}

/**
 * Estado en una palabra: ícono y texto, sin pastilla de color. Lleva fondo costal porque el rojo y el
 * verde no llegan a 4.5:1 sobre pulpa; el margen negativo lo deja alineado con el texto.
 */
export function Insignia({ estado, texto, icono }: Props) {
  const e = ESTILOS[estado]
  return (
    <span className={`-mx-1 inline-flex items-center gap-1.5 bg-costal px-1 text-base font-bold leading-snug ${e.clases}`}>
      <Icono nombre={icono ?? e.icono} className="size-5 shrink-0" />
      <span>{texto ?? t(e.palabra)}</span>
    </span>
  )
}
