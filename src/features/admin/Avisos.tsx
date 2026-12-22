import { useEffect, useRef, type ReactNode } from 'react'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'

export { AvisoError } from '../acceso/AvisoError'

/** Aviso de que el cambio se guardó (anunciado sin interrumpir al lector de pantalla). */
export function AvisoExito({ mensaje }: { mensaje: string | null }) {
  return (
    <div role="status" aria-live="polite">
      {mensaje ? (
        <p className="flex items-start gap-2 rounded-xl border-2 border-verde-texto bg-white p-3 text-base font-semibold text-verde-texto">
          <Icono nombre="completo" className="mt-0.5 size-5 shrink-0" />
          <span>{mensaje}</span>
        </p>
      ) : null}
    </div>
  )
}

interface PropsConfirmacion {
  titulo: string
  children?: ReactNode
  textoConfirmar: string
  ocupado?: boolean
  alConfirmar: () => void
  alCancelar: () => void
}

/**
 * Confirmación en la misma pantalla antes de un cambio importante (por ejemplo, archivar).
 * Recibe el foco al aparecer; Escape cancela.
 */
export function Confirmacion({ titulo, children, textoConfirmar, ocupado = false, alConfirmar, alCancelar }: PropsConfirmacion) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-modal="false"
      aria-label={titulo}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') alCancelar()
      }}
      className="flex flex-col gap-3 rounded-xl border-2 border-granate bg-white p-4 text-tinta focus:outline-3 focus:outline-offset-2 focus:outline-tinta"
    >
      <p className="flex items-start gap-2 font-semibold">
        <Icono nombre="alertas" className="mt-0.5 size-5 shrink-0 text-granate" />
        <span>{titulo}</span>
      </p>
      {children ? <div className="text-base text-tinta-2">{children}</div> : null}
      <div className="flex flex-wrap gap-2">
        <Boton variante="peligro" onClick={alConfirmar} disabled={ocupado}>
          {ocupado ? 'Guardando…' : textoConfirmar}
        </Boton>
        <Boton variante="secundario" onClick={alCancelar} disabled={ocupado}>
          Cancelar
        </Boton>
      </div>
    </div>
  )
}

/** Error al cargar, con botón para volver a intentar. */
export function ErrorCarga({ mensaje, alReintentar }: { mensaje: string; alReintentar: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div role="alert" className="w-full">
        <p className="flex items-start gap-2 rounded-xl border-2 border-granate bg-white p-3 text-base font-semibold text-granate">
          <Icono nombre="alertas" className="mt-0.5 size-5 shrink-0" />
          <span>{mensaje}</span>
        </p>
      </div>
      <Boton variante="secundario" onClick={alReintentar}>
        Reintentar
      </Boton>
    </div>
  )
}
