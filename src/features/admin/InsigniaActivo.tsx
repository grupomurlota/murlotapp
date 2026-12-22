import { Icono } from '../../components/Icono'

interface Props {
  activo: boolean
  /** Palabras a mostrar; por omisión «Activo» e «Inactivo». */
  textoActivo?: string
  textoInactivo?: string
}

/** Estado activo o inactivo de un catálogo. El color nunca va solo: ícono y palabra. */
export function InsigniaActivo({ activo, textoActivo = 'Activo', textoInactivo = 'Inactivo' }: Props) {
  return activo ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-verde-huevo px-3 py-1 text-base font-semibold text-tinta">
      <Icono nombre="completo" className="size-5" />
      <span>{textoActivo}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-tinta-2 bg-costal px-3 py-1 text-base font-semibold text-tinta-2">
      <Icono nombre="cerrar" className="size-5" />
      <span>{textoInactivo}</span>
    </span>
  )
}
