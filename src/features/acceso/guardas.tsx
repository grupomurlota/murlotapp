import { useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Cargando } from '../../components/Cargando'
import { RUTAS_DE_ACCESO } from '../../lib/supabase/destinoAcceso'
import { espaciosPermitidos, rutaInicio, type Espacio } from '../../lib/supabase/roles'
import { SesionContexto, useSesion } from '../../lib/supabase/sesionContexto'
import { PantallaErrorPerfil } from './PantallaErrorPerfil'
import { useSesionDePantalla } from './useSesionDePantalla'

/** Rutas que no necesitan el perfil para abrirse. */
const RUTAS_SIN_PERFIL = ['/cambiar-contrasena', '/salir']

/**
 * Sin sesión → /entrar. Si la cuenta tiene un `destinoAcceso` (contraseña temporal, desactivada o en
 * pausa) → esa pantalla; desde ahí solo se puede salir.
 * Si no se pudo cargar el perfil (y no hay copia en el celular) → aviso con «Reintentar».
 * La pantalla nunca es la única barrera: la base de datos aplica los permisos por fila.
 */
export function RequiereSesion() {
  const estado = useSesion()
  const { cargando, sesion, destinoAcceso, errorPerfil } = estado
  const { pathname } = useLocation()

  // Pantalla de Centros que ya estaba abierta cuando apareció la pausa. Mientras no se navegue, no se
  // quita: puede tener algo escrito sin guardar (LayoutCentros muestra el aviso). Al navegar se olvida.
  const [rutaAbierta, setRutaAbierta] = useState<string | null>(null)
  const seVe = !cargando && sesion !== null && !errorPerfil
  const abierta = seVe && pathname.startsWith('/centros/') && (destinoAcceso === null || rutaAbierta === pathname) ? pathname : null
  if (abierta !== rutaAbierta) setRutaAbierta(abierta)
  const dePantalla = useSesionDePantalla(estado, abierta)

  if (cargando) return <Cargando pantallaCompleta />
  if (!sesion) {
    // Tras salir no se recuerda /salir (volvería a cerrar la sesión al entrar) ni las otras pantallas de acceso.
    const desde = RUTAS_DE_ACCESO.includes(pathname) ? undefined : pathname
    return <Navigate to="/entrar" replace state={desde ? { desde } : undefined} />
  }
  if (destinoAcceso && pathname !== destinoAcceso && pathname !== '/salir' && abierta === null) {
    return <Navigate to={destinoAcceso} replace />
  }
  if (errorPerfil && !RUTAS_SIN_PERFIL.includes(pathname)) return <PantallaErrorPerfil />
  return (
    <SesionContexto value={dePantalla}>
      <Outlet />
    </SesionContexto>
  )
}

/** Solo deja pasar a quien tiene un rol de ese espacio; a los demás los manda a su inicio. */
export function RequiereEspacio({ espacio, children }: { espacio: Espacio; children: ReactNode }) {
  const { roles } = useSesion()
  if (!espaciosPermitidos(roles).includes(espacio)) return <Navigate to={rutaInicio(roles)} replace />
  return children
}

/** `/`: roles de red → Mando; de centro → Centros; clientes → portal. */
export function RedireccionInicio() {
  const { roles } = useSesion()
  return <Navigate to={rutaInicio(roles)} replace />
}
