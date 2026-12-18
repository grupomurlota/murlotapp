import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Icono, type NombreIcono } from '../../components/Icono'
import { ROLES_ADMINISTRACION, espaciosPermitidos, tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { BotonReiniciarDemo } from '../demo/BotonReiniciarDemo'
import { useModoDemo } from '../demo/contextoDemo'

interface Seccion {
  a: string
  etiqueta: string
  icono: NombreIcono
  /** Si se indica, solo la ven estos roles (la base de datos vuelve a revisar). */
  soloRoles?: readonly RolApp[]
}

const SECCIONES: Seccion[] = [
  { a: '/mando/red', etiqueta: 'Red', icono: 'red' },
  { a: '/mando/indicadores', etiqueta: 'Indicadores', icono: 'indicadores' },
  { a: '/mando/alertas', etiqueta: 'Alertas', icono: 'alertas' },
  { a: '/mando/abasto', etiqueta: 'Abasto', icono: 'abasto' },
  { a: '/mando/reportes', etiqueta: 'Reportes', icono: 'reportes' },
  { a: '/mando/administracion', etiqueta: 'Administración', icono: 'administracion', soloRoles: ROLES_ADMINISTRACION },
]

const CLASE_ENLACE =
  'flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-yema'

function ListaMenu({ id }: { id?: string }) {
  const { roles } = useSesion()
  const { pathname } = useLocation()
  const modoDemo = useModoDemo()
  const puedeIrACentros = espaciosPermitidos(roles).includes('centros')
  const visibles = SECCIONES.filter((s) => !s.soloRoles || tieneAlgunRol(roles, s.soloRoles))
  return (
    <div id={id} className="flex flex-col gap-6">
      <ul className="flex flex-col gap-1">
        {visibles.map((s) => (
          <li key={s.a}>
            <NavLink
              to={s.a}
              className={({ isActive }) =>
                `${CLASE_ENLACE} ${isActive ? 'bg-costal text-noche' : 'text-white hover:bg-white/10'}`
              }
            >
              <Icono nombre={s.icono} className="size-6 shrink-0" />
              <span>{s.etiqueta}</span>
            </NavLink>
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-1 border-t border-white/25 pt-4">
        {puedeIrACentros ? (
          <li>
            <Link to="/centros/hoy" className={`${CLASE_ENLACE} text-white hover:bg-white/10`}>
              <Icono nombre="cambiar" className="size-6 shrink-0" />
              <span>Ir a Centros</span>
            </Link>
          </li>
        ) : null}
        <li>
          <Link to="/cambiar-contrasena" state={{ desde: pathname }} className={`${CLASE_ENLACE} text-white hover:bg-white/10`}>
            <Icono nombre="llave" className="size-6 shrink-0" />
            <span>Cambiar contraseña</span>
          </Link>
        </li>
        <li>
          <Link to="/salir" className={`${CLASE_ENLACE} text-white hover:bg-white/10`}>
            <Icono nombre="salir" className="size-6 shrink-0" />
            <span>Salir</span>
          </Link>
        </li>
        {modoDemo ? (
          <li>
            <BotonReiniciarDemo enMenu />
          </li>
        ) : null}
      </ul>
    </div>
  )
}

/** Menú del Mando: lateral color noche en pantallas anchas; desplegable en el celular. */
export function MenuMando() {
  const { persona, sesion } = useSesion()
  const { pathname } = useLocation()
  // El menú del celular queda abierto solo en la página donde se abrió: al navegar se cierra.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null)
  const abierto = abiertoEn === pathname
  const nombre = persona?.nombre ?? sesion?.user.email ?? ''

  return (
    <>
      {/* Celular y tableta vertical */}
      <div className="sticky top-0 z-20 bg-noche text-white lg:hidden">
        <div className="flex min-h-14 items-center justify-between gap-3 px-4">
          <p className="font-titulo text-xl font-extrabold">MurlotApp · Mando</p>
          <button
            type="button"
            onClick={() => setAbiertoEn(abierto ? null : pathname)}
            aria-expanded={abierto}
            aria-controls="menu-mando-celular"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-white/60 px-3 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-yema"
          >
            <Icono nombre={abierto ? 'cerrar' : 'menu'} className="size-6" />
            <span>{abierto ? 'Cerrar' : 'Menú'}</span>
          </button>
        </div>
        {abierto ? (
          <nav aria-label="Secciones del Mando" className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto px-3 pb-4">
            <ListaMenu id="menu-mando-celular" />
          </nav>
        ) : null}
      </div>

      {/* Pantallas anchas */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 overflow-y-auto bg-noche px-3 py-5 text-white lg:flex">
        <div className="px-3">
          <p className="font-titulo text-2xl font-extrabold">MurlotApp</p>
          <p className="text-base text-white/85">Mando</p>
        </div>
        <nav aria-label="Secciones del Mando">
          <ListaMenu />
        </nav>
        {nombre ? <p className="mt-auto px-3 text-base text-white/85">{nombre}</p> : null}
      </aside>
    </>
  )
}
