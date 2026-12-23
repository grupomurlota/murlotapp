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
 * Las columnas toman el ancho de su etiqueta y reparten el sobrante (flex-auto), en lugar de
 * cinco columnas iguales: así «Inventario» cabe completa en un celular de 320 px. En pantallas más
 * angostas la etiqueta se recorta con «…» antes que encimarse.
 */
export function BarraInferior() {
  const { pathname } = useLocation()
  const { volver } = useManejoRuta()
  const barra = useRef<HTMLElement>(null)
  useMargenBarra(barra, 'abajo')
  return (
    <nav
      ref={barra}
      aria-label="Secciones de Centros"
      className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-noche bg-costal pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
    >
      <ul className="mx-auto flex max-w-xl">
        {SECCIONES.map((s) => {
          const activa = dentroDe(pathname, s.a) || dentroDe(volver?.a, s.a)
          return (
            <li key={s.a} className="flex min-w-12 flex-auto">
              <Link
                to={s.a}
                data-recorrido={`pestana-${s.icono}`}
                aria-current={pathname === s.a ? 'page' : activa ? 'true' : undefined}
                className={`flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-0.5 border-t-4 px-0.5 pb-1 text-base leading-tight tracking-tight no-underline focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta ${
                  activa ? 'border-noche font-bold text-noche' : 'border-transparent font-semibold text-tinta-2 hover:text-tinta'
                }`}
              >
                <Icono nombre={s.icono} className="size-6" />
                <span className="max-w-full truncate">{s.etiqueta}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
