import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { marcarEspacio } from './lib/idioma/idioma'
import { useVolverAlLugar } from './lib/useVolverAlLugar'

/** Marco de todas las rutas: una pantalla nueva abre arriba y al volver se queda donde estaba. */
export function Raiz() {
  useVolverAlLugar()
  const { pathname } = useLocation()
  // Al dejar el portal, la pantalla que sigue se pinta antes de que `EspacioIdioma` se quite: sin esto saldría en inglés.
  if (!/^\/(portal|salir)(\/|$)/.test(pathname)) marcarEspacio(false)
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  )
}
