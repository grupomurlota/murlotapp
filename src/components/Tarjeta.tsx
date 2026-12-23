import { useId, type HTMLAttributes, type ReactNode } from 'react'

interface Props extends HTMLAttributes<HTMLElement> {
  titulo?: ReactNode
  /** Nivel del título; por omisión h2. */
  nivel?: 2 | 3
  /** Por omisión, `section`. */
  como?: 'section' | 'article' | 'div' | 'li'
  children?: ReactNode
}

/**
 * Cuadro recto con línea alrededor, para algo que se separa de verdad del resto (un formulario, una
 * confirmación). Para partes de una pantalla usa `Seccion`; para listas, `FilaLista`.
 */
export function Tarjeta({ titulo, nivel = 2, como: Marco = 'section', children, className = '', ...resto }: Props) {
  const id = useId()
  const Titulo = nivel === 2 ? 'h2' : 'h3'
  return (
    <Marco aria-labelledby={titulo ? id : undefined} {...resto} className={`border-2 border-linea bg-costal p-4 text-tinta ${className}`.trim()}>
      {titulo ? (
        <Titulo id={id} className="mb-2 text-xl">
          {titulo}
        </Titulo>
      ) : null}
      {children}
    </Marco>
  )
}
