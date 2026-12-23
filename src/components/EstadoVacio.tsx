import type { ReactNode } from 'react'
import { Huevo } from './Huevo'

interface Props {
  /** Qué pasa, en una frase corta («Aún no hay recepciones»). */
  nota: string
  /** Qué hacer o quién lo hace. */
  detalle?: ReactNode
  /** Acción sugerida: un botón o un enlace. */
  accion?: ReactNode
  /** Lista de verdad vacía (no un permiso, un error ni falta de señal): va con letra a mano. Máximo 5 palabras. */
  vacia?: boolean
  /** Algo que se celebra («¡Todo enviado!»): letra a mano y huevo con palomita. Máximo 5 palabras. */
  celebracion?: boolean
}

/**
 * Cuando no hay nada que mostrar. Un solo aspecto: huevo, frase, qué hacer y la acción. La letra a mano
 * (Permanent Marker) solo con `vacia` o `celebracion`, una por pantalla (docs/05 §3).
 */
export function EstadoVacio({ nota, detalle, accion, vacia = false, celebracion = false }: Props) {
  const aMano = vacia || celebracion
  return (
    <div className="flex flex-col items-start gap-3 py-6">
      <Huevo estado={celebracion ? 'enviado' : 'vacio'} className="size-14" />
      {aMano ? (
        <p className="max-w-full origin-left -rotate-3 py-1 font-marcador text-2xl leading-snug text-noche">{nota}</p>
      ) : (
        <p className="max-w-prose font-titulo text-xl font-extrabold leading-tight text-balance text-noche">{nota}</p>
      )}
      {detalle ? <div className="max-w-prose text-lg leading-snug text-tinta-2">{detalle}</div> : null}
      {accion ? <div className="mt-1 max-w-full">{accion}</div> : null}
    </div>
  )
}
