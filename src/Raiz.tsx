import { Outlet, ScrollRestoration } from 'react-router'
import { useVolverAlLugar } from './lib/useVolverAlLugar'

/** Marco de todas las rutas: una pantalla nueva abre arriba y al volver se queda donde estaba. */
export function Raiz() {
  useVolverAlLugar()
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  )
}
