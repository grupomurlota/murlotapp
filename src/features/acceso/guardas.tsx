import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Cargando } from '../../components/Cargando'
import { espaciosPermitidos, rutaInicio, type Espacio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { PantallaErrorPerfil } from './PantallaErrorPerfil'

/** Rutas que se permiten mientras la contraseña temporal no se ha cambiado. */
const RUTAS_CON_CONTRASENA_TEMPORAL = ['/cambiar-contrasena', '/salir']
/** Rutas que se permiten a una persona desactivada. */
const RUTAS_PERSONA_DESACTIVADA = ['/sin-acceso', '/salir']

/**
 * Sin sesión → /entrar. Con `must_change_password` → /cambiar-contrasena.
 * Si no se pudo cargar el perfil (y no hay copia en el celular) → aviso con «Reintentar».
 * La pantalla nunca es la única barrera: la base de datos aplica los permisos por fila.
 */
export function RequiereSesion() {
  const { cargando, sesion, mustChangePassword, persona, errorPerfil } = useSesion()
  const location = useLocation()
  if (cargando) return <Cargando pantallaCompleta />
  if (!sesion) {
    // Tras salir no se recuerda /salir como destino (volvería a cerrar la sesión al entrar).
    const desde = RUTAS_CON_CONTRASENA_TEMPORAL.includes(location.pathname) ? undefined : location.pathname
    return <Navigate to="/entrar" replace state={desde ? { desde } : undefined} />
  }
  if (persona?.activa === false && !RUTAS_PERSONA_DESACTIVADA.includes(location.pathname)) {
    return <Navigate to="/sin-acceso" replace />
  }
  if (mustChangePassword && !RUTAS_CON_CONTRASENA_TEMPORAL.includes(location.pathname)) {
    return <Navigate to="/cambiar-contrasena" replace />
  }
  if (errorPerfil && !RUTAS_CON_CONTRASENA_TEMPORAL.includes(location.pathname)) {
    return <PantallaErrorPerfil />
  }
  return <Outlet />
}

/** Solo deja pasar a quien tiene un rol de ese espacio; a los demás los manda a su inicio. */
export function RequiereEspacio({ espacio, children }: { espacio: Espacio; children: ReactNode }) {
  const { roles } = useSesion()
  if (!espaciosPermitidos(roles).includes(espacio)) return <Navigate to={rutaInicio(roles)} replace />
  return children
}

/** `/`: roles de red → Mando; el resto → Centros. */
export function RedireccionInicio() {
  const { roles } = useSesion()
  return <Navigate to={rutaInicio(roles)} replace />
}
