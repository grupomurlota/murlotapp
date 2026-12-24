import { useId, useState, type ReactNode } from 'react'
import { Icono } from './Icono'

interface Props {
  titulo: string
  /** Debajo del título, siempre a la vista: qué es o cuántos hay. */
  detalle?: ReactNode
  children: ReactNode
}

/** Como `Seccion`, pero cerrada al abrir la pantalla: para lo que casi nunca se busca. El título la abre. */
export function SeccionPlegada({ titulo, detalle, children }: Props) {
  const id = useId()
  const [abierta, setAbierta] = useState(false)
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t-4 border-noche pt-1">
      <div>
        <h2 className="text-2xl">
          <button
            type="button"
            aria-expanded={abierta}
            aria-controls={`${id}-contenido`}
            onClick={() => setAbierta(!abierta)}
            className="flex min-h-12 w-full items-center justify-between gap-3 text-left hover:bg-pulpa/40 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta active:bg-pulpa/60"
          >
            <span id={id} className="min-w-0 wrap-anywhere">
              {titulo}
            </span>
            <Icono nombre="flecha" className={`size-5 shrink-0 transition-transform ${abierta ? 'rotate-90' : ''}`} />
          </button>
        </h2>
        {detalle ? <p className="text-base text-tinta-2">{detalle}</p> : null}
      </div>
      <div id={`${id}-contenido`} hidden={!abierta}>
        {abierta ? children : null}
      </div>
    </section>
  )
}
