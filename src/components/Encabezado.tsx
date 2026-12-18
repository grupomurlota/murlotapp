import type { ReactNode } from 'react'

interface Props {
  titulo: string
  /** Acciones a la derecha (botones con su propio fondo). */
  acciones?: ReactNode
  /** Nivel del título; por defecto h1. */
  nivel?: 1 | 2
}

/**
 * Barra azul Murlota (#0090D8) con título grande.
 * El blanco sobre azul Murlota solo se usa en texto de 24 px en negrita o más (docs/05, sección 8).
 */
export function Encabezado({ titulo, acciones, nivel = 1 }: Props) {
  const Titulo = nivel === 1 ? 'h1' : 'h2'
  return (
    <header className="flex min-h-16 items-center justify-between gap-3 bg-murlota px-4 py-3 text-white">
      <Titulo className="font-titulo text-3xl font-extrabold leading-tight">{titulo}</Titulo>
      {acciones ? <div className="flex shrink-0 items-center gap-2">{acciones}</div> : null}
    </header>
  )
}
