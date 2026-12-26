import { useLayoutEffect, useRef } from 'react'
import { Link, type To } from 'react-router'

export interface Pestana {
  id: string
  etiqueta: string
  /** Lo que sigue a la etiqueta; en el celular solo se oye. */
  resto?: string
  a: To
}

/**
 * Las partes de una sección del Mando, en un solo renglón que se desliza de lado cuando no cabe. La abierta se lleva a
 * la vista al cargar y al cambiar.
 */
export function Pestanas({ etiqueta, pestanas, abierta }: { etiqueta: string; pestanas: readonly Pestana[]; abierta: string }) {
  const lista = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const suya = lista.current?.querySelector<HTMLElement>('[aria-current="page"]')
    // Al centro, para que se vea que hay más a los lados. Solo mueve el renglón, no la página.
    if (lista.current && suya) lista.current.scrollLeft = suya.offsetLeft - (lista.current.clientWidth - suya.offsetWidth) / 2
  }, [abierta])
  return (
    <nav aria-label={etiqueta} className="border-b-2 border-noche">
      {/* `relative`: `offsetLeft` se mide desde aquí. */}
      <ul ref={lista} role="list" className="relative flex gap-x-5 overflow-x-auto sm:gap-x-8">
        {pestanas.map((p) => (
          <li key={p.id} className="shrink-0">
            <Link
              to={p.a}
              aria-current={abierta === p.id ? 'page' : undefined}
              className={`inline-flex min-h-12 min-w-12 items-center justify-center border-y-4 border-t-transparent text-base whitespace-nowrap no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta ${
                abierta === p.id ? 'border-b-noche font-bold text-noche' : 'border-b-transparent font-semibold text-tinta-2 hover:text-noche'
              }`}
            >
              <span>
                {/* El espacio va fuera del texto oculto: adentro se pierde al leerlo. */}
                {p.etiqueta}
                {p.resto ? <> <span className="max-sm:sr-only">{p.resto}</span></> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
