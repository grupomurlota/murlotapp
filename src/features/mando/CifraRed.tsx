import type { ReactNode } from 'react'

/** Cifra con su nombre arriba y sus notas abajo. */
export function Cifra({ nombre, valor, grande = false, children }: { nombre: string; valor: string; grande?: boolean; children?: ReactNode }) {
  const tamano = grande ? (/\d/.test(valor) ? 'text-3xl' : 'text-2xl') : /\d/.test(valor) ? 'text-xl' : 'text-lg'
  return (
    <div className="min-w-0">
      <dt className="text-base leading-snug font-bold">{nombre}</dt>
      <dd className={`font-titulo leading-tight font-extrabold text-noche tabular-nums ${tamano}`}>{valor}</dd>
      {children}
    </div>
  )
}

export const Nota = ({ children }: { children: ReactNode }) => <dd className="text-base leading-snug text-pretty text-tinta-2">{children}</dd>
