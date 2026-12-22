import { NavLink } from 'react-router'
import { Icono, type NombreIcono } from '../../components/Icono'

const SECCIONES: { a: string; etiqueta: string; icono: NombreIcono }[] = [
  { a: '/centros/hoy', etiqueta: 'Hoy', icono: 'hoy' },
  { a: '/centros/capturar', etiqueta: 'Capturar', icono: 'capturar' },
  { a: '/centros/parvadas', etiqueta: 'Parvadas', icono: 'parvadas' },
  { a: '/centros/inventario', etiqueta: 'Inventario', icono: 'inventario' },
  { a: '/centros/mas', etiqueta: 'Más', icono: 'mas' },
]

/**
 * Barra inferior del espacio Centros: ícono + etiqueta de 16 px, zonas táctiles de 56 px de alto
 * y al menos 48 px de ancho.
 * Las columnas toman el ancho de su etiqueta y reparten el sobrante (flex-auto), en lugar de
 * cinco columnas iguales: así «Inventario» (unos 78 px a 16 px) cabe completa en un celular de
 * 360 px y las cinco etiquetas quedan a 16 px, como pide docs/05. En pantallas de menos de 320 px
 * la etiqueta se recorta con «…» antes que encimarse.
 * Foco visible: en la pestaña activa (fondo #00679E) el anillo es blanco; en las demás, azul botón.
 */
export function BarraInferior() {
  return (
    <nav
      aria-label="Secciones de Centros"
      className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-pulpa bg-costal pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex max-w-xl">
        {SECCIONES.map((s) => (
          <li key={s.a} className="flex min-w-12 flex-auto">
            <NavLink
              to={s.a}
              className={({ isActive }) =>
                `flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-base font-semibold leading-tight tracking-tight focus-visible:outline-3 focus-visible:-outline-offset-4 ${
                  isActive
                    ? 'bg-boton text-white focus-visible:outline-white'
                    : 'text-tinta-2 hover:bg-pulpa hover:text-tinta focus-visible:outline-boton'
                }`
              }
            >
              <Icono nombre={s.icono} className="size-6" />
              <span className="max-w-full truncate">{s.etiqueta}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
