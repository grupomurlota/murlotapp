import { useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { Icono, type NombreIcono } from '../../components/Icono'
import { useMargenBarra } from '../../lib/useMargenBarra'

/** Una sección aparece aquí cuando se publica. Caben cinco. */
const SECCIONES: { a: string; etiqueta: string; icono: NombreIcono }[] = [
  { a: '/portal', etiqueta: 'Inicio', icono: 'inicio' },
  { a: '/portal/cuenta', etiqueta: 'Cuenta', icono: 'cuenta' },
]

/** Barra inferior del portal, con las medidas de la de Centros (`BarraInferior`). */
export function BarraPortal() {
  const { pathname } = useLocation()
  const actual = SECCIONES.slice(1).find((s) => pathname === s.a || pathname.startsWith(`${s.a}/`))?.a ?? '/portal'
  const barra = useRef<HTMLElement>(null)
  useMargenBarra(barra, 'abajo')
  return (
    <nav
      ref={barra}
      aria-label="Secciones del portal"
      className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-noche bg-costal pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] print:hidden"
    >
      <ul
        className="mx-auto grid max-w-xl"
        style={{ gridTemplateColumns: `repeat(${SECCIONES.length}, minmax(48px, auto))` }}
      >
        {SECCIONES.map((s) => {
          const activa = s.a === actual
          return (
            <li key={s.a} className="flex min-w-0">
              <Link
                to={s.a}
                aria-current={pathname === s.a ? 'page' : activa ? 'true' : undefined}
                className={`flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-0.5 border-t-4 px-0.5 pb-1 text-center text-[length:min(1rem,max(16px,6.5vw))] leading-tight tracking-tight no-underline focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta ${
                  activa ? 'border-noche font-bold text-noche' : 'border-transparent font-semibold text-tinta-2 hover:text-tinta'
                }`}
              >
                <Icono nombre={s.icono} className="size-[min(1.5rem,40px)] shrink-0" />
                <span className="max-w-full wrap-anywhere hyphens-auto">{s.etiqueta}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
