import { Link } from 'react-router'
import { useEnLinea } from '../lib/offline/useEnLinea'
import { Icono } from './Icono'

interface Props {
  /** Capturas guardadas en el celular que faltan por enviar (incluye las que tienen error). */
  porEnviar?: number
  /** De esas, las que el servidor rechazó y esperan a la persona. */
  conError?: number
  /** true mientras alguna captura se está enviando. */
  enviando?: boolean
  /** Si se indica, la barra es un enlace (a Pendientes por enviar). */
  a?: string
}

/**
 * Siempre se sabe si se envió (docs/05 §2): conexión y pendientes por enviar, anunciados al lector
 * de pantalla. «Sin señal · 3 por enviar», «En línea · enviando…», «En línea · todo enviado».
 * El color nunca va solo: ícono y palabras.
 */
export function BarraConexion({ porEnviar = 0, conError = 0, enviando = false, a }: Props) {
  const enLinea = useEnLinea()
  let detalle: string | null
  if (enLinea && enviando) detalle = 'enviando…'
  else if (porEnviar > 0) detalle = conError > 0 ? `${porEnviar} por enviar (${conError} con error)` : `${porEnviar} por enviar`
  else detalle = enLinea && a ? 'todo enviado' : null

  const contenido = (
    <>
      <span className="inline-flex min-w-0 items-center gap-2">
        <Icono nombre={enLinea ? 'enLinea' : 'sinSenal'} className="size-5 shrink-0" />
        <span>
          {enLinea ? 'En línea' : 'Sin señal'}
          {detalle ? <span>{` · ${detalle}`}</span> : null}
        </span>
        {!enLinea ? <span className="sr-only">. Lo que captures se guarda en tu celular.</span> : null}
      </span>
      {a ? (
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <Icono nombre={porEnviar > 0 ? 'pendiente' : 'completo'} className="size-5" />
          <span className="underline underline-offset-2">Ver</span>
          <span className="sr-only"> pendientes por enviar</span>
        </span>
      ) : porEnviar > 0 ? (
        <Icono nombre="pendiente" className="size-5 shrink-0" />
      ) : null}
    </>
  )

  const clases = `flex min-h-12 items-center justify-between gap-2 px-4 py-1.5 text-base font-semibold ${
    conError > 0 ? 'bg-yema text-yema-texto' : enLinea ? 'bg-verde-huevo text-tinta' : 'bg-yema text-yema-texto'
  }`

  return (
    <div role="status" aria-live="polite">
      {a ? (
        <Link
          to={a}
          className={`${clases} no-underline focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta`}
        >
          {contenido}
        </Link>
      ) : (
        <div className={clases}>{contenido}</div>
      )}
    </div>
  )
}
