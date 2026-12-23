import type { ReactNode } from 'react'

/** Claves como REP-DOMI-01: mayúsculas o números unidos con guiones. */
const CLAVE = /([\p{Lu}\d]+(?:-[\p{Lu}\d]+)+)/u

/**
 * Texto en el que las claves (REP-DOMI-01) no se parten entre renglones: el navegador corta después
 * de cada guion. Solo se parten si no caben ni en un renglón completo.
 */
export function SinCortar({ children }: { children: ReactNode }): ReactNode {
  if (typeof children !== 'string' || !CLAVE.test(children)) return children
  return children.split(CLAVE).map((parte, i) =>
    // Con un grupo de captura, `split` deja las claves en las posiciones impares.
    i % 2 === 1 ? (
      <span key={i} className="inline-block max-w-full">
        {parte}
      </span>
    ) : (
      parte
    ),
  )
}
