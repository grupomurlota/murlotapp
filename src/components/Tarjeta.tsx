import type { HTMLAttributes, ReactNode } from 'react'

interface Props extends HTMLAttributes<HTMLElement> {
  titulo?: ReactNode
  children?: ReactNode
}

/** Tarjeta pulpa (#D8D3C9) para agrupar contenido. */
export function Tarjeta({ titulo, children, className = '', ...resto }: Props) {
  return (
    <section className={`rounded-2xl bg-pulpa p-4 text-tinta ${className}`.trim()} {...resto}>
      {titulo ? <h2 className="mb-2 font-titulo text-xl font-semibold">{titulo}</h2> : null}
      {children}
    </section>
  )
}
