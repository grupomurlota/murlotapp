import { useId, type HTMLAttributes, type ReactNode } from 'react'

interface Props extends HTMLAttributes<HTMLElement> {
  titulo: ReactNode
  /** Nivel del título; por omisión h2. */
  nivel?: 2 | 3
  /** Debajo del título, en gris: qué es o de cuándo. */
  detalle?: ReactNode
  /** A la derecha del título: un estado (`Insignia`) o un enlace. */
  accion?: ReactNode
  /** El título solo se lee en voz alta (cuando la pantalla ya lo dice). */
  tituloOculto?: boolean
  children?: ReactNode
}

/**
 * Parte de una pantalla: línea noche de 4 px arriba y título. Reemplaza a la tarjeta de color. En papel la línea es del
 * título, para que no se quede sola al final de una hoja.
 */
export function Seccion({ titulo, nivel = 2, detalle, accion, tituloOculto = false, className = '', children, ...resto }: Props) {
  const id = useId()
  const Titulo = nivel === 2 ? 'h2' : 'h3'
  return (
    <section aria-labelledby={id} {...resto} className={`flex flex-col gap-3 border-t-4 border-noche pt-3 print:border-t-0 print:pt-0 ${className}`.trim()}>
      <div className={tituloOculto ? 'sr-only' : 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-noche print:break-inside-avoid print:border-t-4 print:pt-3'}>
        <div className="min-w-0">
          <Titulo id={id} className={nivel === 2 ? 'text-[min(1.5rem,9.5vw)]/[1.333]' : 'text-xl'}>
            {titulo}
          </Titulo>
          {detalle ? <p className="text-base text-tinta-2">{detalle}</p> : null}
        </div>
        {accion}
      </div>
      {children}
    </section>
  )
}
