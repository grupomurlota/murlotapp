import { useId, useState, type ReactNode } from 'react'
import { Icono } from '../../components/Icono'

/** En computadora todo cabe a la vista; en celular, lo que no urge empieza plegado. */
const esPantallaAncha = () => typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 64rem)').matches

interface Props {
  titulo: string
  /** 2: una parte de la pantalla, como `Seccion`. 3: algo dentro de una parte. */
  nivel?: 2 | 3
  /** Lo esencial, mientras está plegado. */
  resumen?: string | null
  /** Junto al título, plegado o no: una alerta nunca queda escondida. */
  insignia?: ReactNode
  /** Empieza abierto también en celular. */
  abierto?: boolean
  children: ReactNode
}

/** Una parte que se pliega al tocar su título. Abierta en computadora; en celular, solo si `abierto`. */
export function Plegable({ titulo, nivel = 2, resumen, insignia, abierto = false, children }: Props) {
  const id = useId()
  // Solo cómo empieza: después manda quien la toca.
  const [inicial] = useState(() => abierto || esPantallaAncha())
  const Titulo = nivel === 2 ? 'h2' : 'h3'
  const Marco = nivel === 2 ? 'section' : 'div'
  return (
    <Marco aria-labelledby={nivel === 2 ? id : undefined} className={nivel === 2 ? 'border-t-4 border-noche' : 'min-w-0'}>
      <details open={inicial} className="group/plegable">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2 hover:bg-pulpa focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <Titulo id={id} className={nivel === 2 ? 'text-[min(1.5rem,9.5vw)]/[1.333]' : 'text-xl'}>
                {titulo}
              </Titulo>
              {insignia}
            </span>
            {resumen ? <span className="block text-base text-tinta-2 group-open/plegable:hidden">{resumen}</span> : null}
          </span>
          <Icono nombre="flecha" className="size-5 shrink-0 text-noche transition-transform group-open/plegable:rotate-90" />
        </summary>
        {children}
      </details>
    </Marco>
  )
}
