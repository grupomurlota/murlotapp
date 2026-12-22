import type { ReactNode } from 'react'

interface Props {
  /** Nota a mano (Permanent Marker), por ejemplo "Aquí verás tus parvadas muy pronto". */
  nota: string
  /** Texto de apoyo opcional, en letra normal. */
  detalle?: ReactNode
  /** Acción sugerida: un botón o un enlace. */
  accion?: ReactNode
}

export function EstadoVacio({ nota, detalle, accion }: Props) {
  return (
    <div className="flex flex-col items-center gap-4 px-4 py-10 text-center">
      <p className="max-w-sm -rotate-1 font-marcador text-2xl leading-snug text-tinta">{nota}</p>
      {detalle ? <p className="max-w-sm text-base text-tinta-2">{detalle}</p> : null}
      {accion ? <div>{accion}</div> : null}
    </div>
  )
}
