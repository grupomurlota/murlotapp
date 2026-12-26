import { useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { Icono, type NombreIcono } from '../../components/Icono'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { useManejoRuta } from '../../lib/useTituloRuta'

const SECCIONES: { a: string; etiqueta: string; icono: NombreIcono }[] = [
  { a: '/centros/hoy', etiqueta: 'Hoy', icono: 'hoy' },
  { a: '/centros/capturar', etiqueta: 'Capturar', icono: 'capturar' },
  { a: '/centros/parvadas', etiqueta: 'Parvadas', icono: 'parvadas' },
  { a: '/centros/inventario', etiqueta: 'Inventario', icono: 'inventario' },
  { a: '/centros/mas', etiqueta: 'Más', icono: 'mas' },
]

const dentroDe = (ruta: string | undefined, seccion: string) => ruta === seccion || Boolean(ruta?.startsWith(`${seccion}/`))

/**
 * Barra inferior del espacio Centros: ícono + etiqueta de 16 px, zonas táctiles de 64 px de alto
 * y al menos 48 px de ancho. La sección activa lleva una barra noche arriba y letra más gruesa; en una
 * pantalla interior (Vacunas) sigue marcada la sección a la que pertenece (Más).
 * Las columnas toman el ancho de su etiqueta y reparten el sobrante, en lugar de cinco columnas
 * iguales: así «Inventario» cabe completa en un celular de 320 px.
 * Con letra grande o pantalla más angosta las cinco siguen dentro de la pantalla: cada columna mide
 * al menos 48 px (en pixeles, para que no crezca con la letra), las etiquetas cortas se quedan
 * enteras y las largas bajan a un segundo renglón («Inven-tario»). La letra crece con la del
 * celular hasta donde «Inventario» cabe en dos renglones (6.5 % del ancho de la pantalla: 21 px a
 * 320 px, nunca menos de 16 px); más grande, la barra taparía media pantalla.
 */
export function BarraInferior() {
  const { pathname } = useLocation()
  const { volver } = useManejoRuta()
  // Una pantalla de más adentro (agregar un pendiente) regresa a otra que tampoco está en la barra: es de Más.
  const actual = SECCIONES.find((s) => dentroDe(pathname, s.a) || dentroDe(volver?.a, s.a))?.a ?? '/centros/mas'
  const barra = useRef<HTMLElement>(null)
  useMargenBarra(barra, 'abajo')
  return (
    <nav
      ref={barra}
      aria-label="Secciones de Centros"
      className="fixed inset-x-0 bottom-0 z-20 print:hidden border-t-2 border-noche bg-costal pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      {/* Una columna por sección (son cinco): de 48 px al ancho de su etiqueta, y el sobrante se reparte. */}
      <ul className="mx-auto grid max-w-xl grid-cols-[repeat(5,minmax(48px,auto))]">
        {SECCIONES.map((s) => {
          const activa = s.a === actual
          return (
            <li key={s.a} className="flex min-w-0">
              <Link
                to={s.a}
                data-recorrido={`pestana-${s.icono}`}
                aria-current={pathname === s.a ? 'page' : activa ? 'true' : undefined}
                className={`flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-0.5 border-t-4 px-0.5 pb-1 text-center text-[length:min(1rem,max(16px,6.5vw))] leading-tight tracking-tight no-underline focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta ${
                  activa ? 'border-noche font-bold text-noche' : 'border-transparent font-semibold text-tinta-2 hover:text-tinta'
                }`}
              >
                <Icono nombre={s.icono} className="size-[min(1.5rem,40px)] shrink-0" />
                <span className="max-w-full wrap-anywhere hyphens-auto">
                  {s.etiqueta}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
