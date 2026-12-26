import { useRef, useState, type KeyboardEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Icono, type NombreIcono } from '../../components/Icono'
import { useAvisos } from '../../lib/offline/avisos'
import { ROLES_ADMINISTRACION, ROLES_PENDIENTES_RED, ROLES_REPORTES, espaciosPermitidos, tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { Campana } from '../avisos/Campana'
import { BotonReiniciarDemo } from '../demo/BotonReiniciarDemo'
import { useModoDemo } from '../demo/contextoDemo'

interface Seccion {
  a: string
  etiqueta: string
  icono: NombreIcono
  /** Todavía no está lista: se dice en el menú, antes de entrar. */
  enPreparacion?: boolean
  /** Si se indica, solo la ven estos roles (la base de datos vuelve a revisar). */
  soloRoles?: readonly RolApp[]
}

const SECCIONES: Seccion[] = [
  { a: '/mando/red', etiqueta: 'Red', icono: 'red' },
  { a: '/mando/indicadores', etiqueta: 'Indicadores', icono: 'indicadores' },
  { a: '/mando/alertas', etiqueta: 'Alertas', icono: 'alertas' },
  { a: '/mando/pendientes', etiqueta: 'Pendientes', icono: 'lista', soloRoles: ROLES_PENDIENTES_RED },
  { a: '/mando/clientes', etiqueta: 'Clientes', icono: 'cuenta' },
  { a: '/mando/abasto', etiqueta: 'Abasto', icono: 'abasto', enPreparacion: true },
  { a: '/mando/reportes', etiqueta: 'Reportes', icono: 'reportes', soloRoles: ROLES_REPORTES },
  { a: '/mando/administracion', etiqueta: 'Administración', icono: 'administracion', soloRoles: ROLES_ADMINISTRACION },
]

const CLASE_ENLACE =
  'flex min-h-12 items-center gap-3 px-4 py-1.5 text-[1.0625rem] leading-tight no-underline focus-visible:outline-3 focus-visible:-outline-offset-4'
// Foco: blanco sobre noche; en la sección activa (fondo costal), tinta.
const CLASE_NOCHE = `${CLASE_ENLACE} font-semibold text-white hover:bg-white/10 focus-visible:outline-white`
const CLASE_ACTIVA = `${CLASE_ENLACE} bg-costal font-bold text-noche focus-visible:outline-tinta`

function Marca({ className }: { className: string }) {
  return (
    <img
      src="/marca/sello.png"
      alt="Grupo Murlota"
      width={48}
      height={48}
      className={`shrink-0 rounded-full bg-white ${className}`}
    />
  )
}

function ListaMenu({ id }: { id?: string }) {
  const { persona, sesion, roles } = useSesion()
  const { pathname } = useLocation()
  const modoDemo = useModoDemo()
  const { bandeja, nuevos } = useAvisos()
  const puedeIrACentros = espaciosPermitidos(roles).includes('centros')
  const visibles = SECCIONES.filter((s) => !s.soloRoles || tieneAlgunRol(roles, s.soloRoles))
  const nombre = persona?.nombre ?? sesion?.user.email ?? ''
  return (
    <div id={id} className="flex flex-1 flex-col gap-6">
      <ul className="flex flex-col">
        {bandeja ? (
          <li>
            <NavLink to="/mando/avisos" className={({ isActive }) => (isActive ? CLASE_ACTIVA : CLASE_NOCHE)}>
              <Icono nombre="campana" className="size-6 shrink-0" />
              <span>
                Avisos{' '}
                {nuevos.length > 0 ? <span className="block text-base font-normal">{nuevos.length === 1 ? '1 nuevo' : `${nuevos.length} nuevos`}</span> : null}
              </span>
            </NavLink>
          </li>
        ) : null}
        {visibles.map((s) => (
          <li key={s.a}>
            <NavLink to={s.a} data-recorrido={`menu-${s.icono}`} className={({ isActive }) => (isActive ? CLASE_ACTIVA : CLASE_NOCHE)}>
              <Icono nombre={s.icono} className="size-6 shrink-0" />
              <span>
                {s.etiqueta}
                {s.enPreparacion ? <span className="block text-base font-normal">En preparación</span> : null}
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="mt-auto border-t border-white/25 pt-4">
        {nombre ? <p className="px-4 pb-1 text-base font-bold break-words">{nombre}</p> : null}
        <ul className="flex flex-col">
          <li>
            <NavLink to="/mando/ayuda" data-recorrido="menu-ayuda" className={({ isActive }) => (isActive ? CLASE_ACTIVA : CLASE_NOCHE)}>
              <Icono nombre="informacion" className="size-6 shrink-0" />
              <span>Ayuda</span>
            </NavLink>
          </li>
          {puedeIrACentros ? (
            <li>
              <Link to="/centros/hoy" className={CLASE_NOCHE}>
                <Icono nombre="cambiar" className="size-6 shrink-0" />
                <span>Ir a Centros</span>
              </Link>
            </li>
          ) : null}
          <li>
            <Link to="/cambiar-contrasena" state={{ desde: pathname }} className={CLASE_NOCHE}>
              <Icono nombre="llave" className="size-6 shrink-0" />
              <span>Cambiar contraseña</span>
            </Link>
          </li>
          <li>
            <Link to="/salir" className={CLASE_NOCHE}>
              <Icono nombre="salir" className="size-6 shrink-0" />
              <span>Salir</span>
            </Link>
          </li>
          {modoDemo ? (
            <li className="px-1">
              <BotonReiniciarDemo enMenu />
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  )
}

/** Menú del Mando: lateral color noche en pantallas anchas; desplegable en el celular. */
export function MenuMando() {
  const barra = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  useMargenBarra(barra)
  const { pathname } = useLocation()
  // El menú del celular queda abierto solo en la página donde se abrió: al navegar se cierra.
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null)
  const abierto = abiertoEn === pathname
  const cerrarConEscape = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !abierto) return
    setAbiertoEn(null)
    boton.current?.focus()
  }

  return (
    <>
      {/* Celular y tableta vertical */}
      <div ref={barra} onKeyDown={cerrarConEscape} className="@container sticky top-0 z-20 bg-noche text-white lg:hidden print:hidden">
        {/* Con letra muy grande el nombre no cabe y queda solo el sello; el botón del menú nunca se encoge ni se sale. */}
        <div className="flex min-h-14 flex-wrap items-center justify-end gap-x-[10px] pr-1 pl-[min(1rem,16px)]">
          <Marca className="size-[min(2.25rem,48px)] p-0.5" />
          <p className="min-w-0 flex-1 truncate font-titulo text-[1.1875rem] font-extrabold @max-3xs:sr-only">MurlotApp</p>
          <Campana a="/mando/avisos" className="focus-visible:outline-white" />
          <button
            ref={boton}
            type="button"
            data-recorrido="menu-boton"
            onClick={() => setAbiertoEn(abierto ? null : pathname)}
            aria-expanded={abierto}
            aria-controls="menu-mando-celular"
            className="inline-flex min-h-12 shrink-0 items-center gap-2 px-3 font-semibold focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-white"
          >
            <Icono nombre={abierto ? 'cerrar' : 'menu'} className="size-6 shrink-0" />
            <span>{abierto ? 'Cerrar' : 'Menú'}</span>
          </button>
        </div>
        {abierto ? (
          <nav aria-label="Secciones del Mando" className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-white/25 pb-4">
            <ListaMenu id="menu-mando-celular" />
          </nav>
        ) : null}
      </div>

      {/* Pantallas anchas */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-5 overflow-y-auto bg-noche py-5 text-white lg:flex print:hidden">
        <div className="flex items-center gap-3 px-4">
          <Marca className="size-12 p-[3px]" />
          <p className="font-titulo text-[1.375rem] leading-tight font-extrabold">MurlotApp</p>
        </div>
        <nav aria-label="Secciones del Mando" className="flex flex-1 flex-col">
          <ListaMenu />
        </nav>
      </aside>
    </>
  )
}
