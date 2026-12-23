import { Link } from 'react-router'
import { useEnLinea } from '../lib/offline/useEnLinea'
import { Icono, type NombreIcono } from './Icono'

interface PropsConexion {
  /** Capturas guardadas en el celular que faltan por enviar (incluye las que tienen error). */
  porEnviar?: number
  /** De esas, las que el servidor rechazó y esperan a la persona. */
  conError?: number
  /** true mientras alguna captura se está enviando. */
  enviando?: boolean
}

/** Lo más importante primero: error, sin señal, enviando, por enviar y, si no hay nada, en línea. */
function resumir({ porEnviar = 0, conError = 0, enviando = false }: PropsConexion, enLinea: boolean): [NombreIcono, string, string] {
  if (conError > 0) return ['error', `${conError} con error`, 'text-error']
  if (!enLinea) return ['sinSenal', 'Sin señal', 'text-tinta-2']
  if (enviando) return ['enviado', 'Enviando', 'text-tinta-2']
  if (porEnviar > 0) return ['pendiente', `${porEnviar} por enviar`, 'text-tinta-2']
  return ['completo', 'En línea', 'text-exito']
}

/** Estado de la conexión en la barra de arriba, en dos o tres palabras. Lleva a lo que falta por enviar. */
export function EnlaceConexion({ a, ...conexion }: PropsConexion & { a: string }) {
  const [icono, texto, color] = resumir(conexion, useEnLinea())
  return (
    <Link
      to={a}
      data-recorrido="conexion"
      className={`inline-flex min-h-12 shrink-0 items-center gap-1 text-base font-semibold whitespace-nowrap no-underline focus-visible:outline-3 focus-visible:outline-tinta ${color}`}
    >
      <Icono nombre={icono} className="size-5 shrink-0" />
      <span>{texto}</span>
      <span className="sr-only">. Ver pendientes por enviar</span>
    </Link>
  )
}

/**
 * Siempre se sabe si se envió (docs/05 §2). Sin señal es una franja noche bajo la barra; con señal
 * solo la oye el lector de pantalla. La región siempre está, para que se anuncie cada cambio.
 */
export function FranjaConexion({ porEnviar = 0, conError = 0, enviando = false }: PropsConexion) {
  const enLinea = useEnLinea()
  const conteo = porEnviar > 0 ? `${porEnviar} por enviar${conError > 0 ? `, ${conError} con error` : ''}.` : null
  return (
    <div role="status" aria-live="polite">
      {enLinea ? (
        // «Nada en espera» y no «todo enviado»: se confundía con las rutinas del día.
        <p className="sr-only">En línea. {enviando ? 'Enviando.' : (conteo ?? 'Nada en espera.')}</p>
      ) : (
        <div className="bg-noche text-white">
          <p className="mx-auto max-w-xl px-4 py-2 text-base leading-snug">
            <span className="font-bold">Sin señal.</span> Lo que captures se guarda aquí y se envía solo.
            {conteo ? <span className="font-bold"> {conteo}</span> : null}
          </p>
        </div>
      )}
    </div>
  )
}
