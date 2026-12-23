import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icono } from './Icono'

interface Props {
  titulo: string
  /** Acciones o estado a la derecha («Guardado»). */
  acciones?: ReactNode
  /** Nivel del título; por defecto h1. */
  nivel?: 1 | 2
  /** Flecha para regresar (48 px): a dónde y cómo se llama («Volver a Hoy»). */
  volver?: { a: string; texto: string }
}

/** Barra de arriba: costal con línea noche de 2 px, 56 px de alto, título y, si aplica, regreso. */
export function Encabezado({ titulo, acciones, nivel = 1, volver }: Props) {
  const Titulo = nivel === 1 ? 'h1' : 'h2'
  return (
    <header className={`flex min-h-14 items-center gap-2 border-b-2 border-noche bg-costal pr-4 ${volver ? 'pl-1' : 'pl-4'}`}>
      {volver ? (
        <Link
          to={volver.a}
          className="inline-flex size-12 shrink-0 items-center justify-center text-noche focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta"
        >
          <Icono nombre="atras" className="size-6" />
          <span className="sr-only">{volver.texto}</span>
        </Link>
      ) : null}
      <Titulo className="min-w-0 flex-1 py-1 text-xl leading-tight">{titulo}</Titulo>
      {acciones ? <div className="flex shrink-0 items-center gap-2">{acciones}</div> : null}
    </header>
  )
}
