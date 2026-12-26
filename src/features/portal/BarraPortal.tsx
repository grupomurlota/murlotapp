import { useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { Icono, type NombreIcono } from '../../components/Icono'
import { m, t } from '../../lib/idioma/idioma'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { useIncidencias } from './incidenciasPortal'

/** `ancla`: lo que señala el recorrido inicial (`data-recorrido`). */
const SECCIONES: { a: string; etiqueta: string; icono: NombreIcono; ancla: string }[] = [
  { a: '/portal', etiqueta: m('Inicio'), icono: 'inicio', ancla: 'portal-inicio' },
  { a: '/portal/biblioteca', etiqueta: m('Biblioteca'), icono: 'reportes', ancla: 'portal-biblioteca' },
  { a: '/portal/incidencias', etiqueta: m('Incidencias'), icono: 'alertas', ancla: 'portal-incidencias' },
  { a: '/portal/solicitudes', etiqueta: m('Solicitudes'), icono: 'lista', ancla: 'portal-solicitudes' },
]

/**
 * Barra inferior del portal, como la de Centros (`BarraInferior`). Son cuatro secciones y la letra crece hasta el 5.3 %
 * del ancho de la pantalla: así «Incidencias» y «Solicitudes» caben enteras desde 320 px. Cuenta se abre desde Inicio.
 */
export function BarraPortal() {
  const { pathname } = useLocation()
  const actual = SECCIONES.slice(1).find((s) => pathname === s.a || pathname.startsWith(`${s.a}/`))?.a ?? '/portal'
  const { nuevas } = useIncidencias()
  const barra = useRef<HTMLElement>(null)
  useMargenBarra(barra, 'abajo')
  return (
    <nav
      ref={barra}
      aria-label={t('Secciones del portal')}
      className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-noche bg-costal pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] print:hidden"
    >
      <ul
        className="mx-auto grid max-w-xl"
        style={{ gridTemplateColumns: `repeat(${SECCIONES.length}, minmax(48px, auto))` }}
      >
        {SECCIONES.map((s) => {
          const activa = s.a === actual
          const marcada = s.a === '/portal/incidencias' && nuevas.size > 0
          return (
            <li key={s.a} className="flex min-w-0">
              <Link
                to={s.a}
                data-recorrido={s.ancla}
                aria-current={pathname === s.a ? 'page' : activa ? 'true' : undefined}
                className={`flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-0.5 border-t-4 px-0.5 pb-1 text-center text-[length:min(1rem,max(16px,5.3vw))] leading-tight tracking-tight no-underline focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta ${
                  activa ? 'border-noche font-bold text-noche' : 'border-transparent font-semibold text-tinta-2 hover:text-tinta'
                }`}
              >
                <span className="relative">
                  <Icono nombre={s.icono} className="size-[min(1.5rem,40px)] shrink-0" />
                  {marcada ? <span aria-hidden="true" className="absolute -top-0.5 -right-1.5 size-3 rounded-full border-2 border-costal bg-noche" /> : null}
                </span>
                <span className="max-w-full wrap-anywhere hyphens-auto">
                  {t(s.etiqueta)}
                  {marcada ? <span className="sr-only">. {t('Le respondieron')}</span> : null}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
