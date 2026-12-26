import { NavLink } from 'react-router'
import { Icono } from '../../components/Icono'
import { t } from '../../lib/idioma/idioma'
import { useAvisos } from '../../lib/offline/avisos'

/** El número en la campana no pasa de dos cifras: no le quita lugar al centro. */
const cuantos = (n: number) => (n > 99 ? '99+' : String(n))
const enVoz = (n: number) => (n === 0 ? t('Avisos. Ninguno nuevo') : n === 1 ? t('Avisos: 1 nuevo') : t('Avisos: {n} nuevos', { n }))

/**
 * Campana de la barra de arriba, con el número de avisos nuevos. No aparece si el rol no recibe avisos o si la base
 * todavía no los tiene.
 */
export function Campana({ a, className = '' }: { a: string; className?: string }) {
  const { bandeja, nuevos } = useAvisos()
  if (!bandeja) return null
  return (
    <NavLink
      to={a}
      aria-label={enVoz(nuevos.length)}
      className={`inline-flex min-h-12 min-w-[min(3rem,48px)] shrink-0 items-center justify-center gap-0.5 text-base font-bold no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 ${className}`}
    >
      <Icono nombre="campana" className="size-[min(1.5rem,28px)] shrink-0" />
      {nuevos.length > 0 ? <span className="tabular-nums">{cuantos(nuevos.length)}</span> : null}
    </NavLink>
  )
}
