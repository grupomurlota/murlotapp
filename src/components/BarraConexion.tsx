import { useEnLinea } from '../lib/offline/useEnLinea'
import { Icono } from './Icono'

interface Props {
  /** Capturas guardadas en el celular que faltan por enviar. El bloque 2 lo conecta a la cola. */
  porEnviar?: number
}

/** Siempre se sabe si se envió: conexión y pendientes por enviar, anunciados al lector de pantalla. */
export function BarraConexion({ porEnviar = 0 }: Props) {
  const enLinea = useEnLinea()
  const pendientes = porEnviar > 0 ? `${porEnviar} por enviar` : null
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex min-h-10 items-center justify-between gap-2 px-4 py-1.5 text-base font-semibold ${
        enLinea ? 'bg-verde-huevo text-tinta' : 'bg-yema text-yema-texto'
      }`}
    >
      <span className="inline-flex items-center gap-2">
        <Icono nombre={enLinea ? 'enLinea' : 'sinSenal'} className="size-5" />
        <span>{enLinea ? 'En línea' : 'Sin señal'}</span>
        {!enLinea ? <span className="sr-only">. Lo que captures se guarda en tu celular.</span> : null}
      </span>
      {pendientes ? (
        <span className="inline-flex items-center gap-1.5">
          <Icono nombre="pendiente" className="size-5" />
          <span>{pendientes}</span>
        </span>
      ) : null}
    </div>
  )
}
