import { Icono, type NombreIcono } from './Icono'

export type EstadoInsignia = 'pendiente' | 'enviado' | 'alerta' | 'completo'

/** El color nunca va solo: cada estado lleva ícono y palabra. */
const ESTILOS: Record<EstadoInsignia, { palabra: string; icono: NombreIcono; clases: string }> = {
  pendiente: { palabra: 'Pendiente', icono: 'pendiente', clases: 'bg-yema text-yema-texto' },
  enviado: { palabra: 'Enviado', icono: 'enviado', clases: 'border-2 border-verde-texto bg-costal text-verde-texto' },
  alerta: { palabra: 'Alerta', icono: 'alertas', clases: 'bg-granate text-white' },
  completo: { palabra: 'Completo', icono: 'completo', clases: 'bg-verde-huevo text-tinta' },
}

interface Props {
  estado: EstadoInsignia
  /** Cambia la palabra (por ejemplo "3 pendientes"); el ícono y el color se conservan. */
  texto?: string
}

export function Insignia({ estado, texto }: Props) {
  const { palabra, icono, clases } = ESTILOS[estado]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-semibold ${clases}`}>
      <Icono nombre={icono} className="size-5" />
      <span>{texto ?? palabra}</span>
    </span>
  )
}
