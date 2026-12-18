import { Outlet } from 'react-router'
import { Encabezado } from '../../components/Encabezado'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { useTituloRuta } from '../../lib/useTituloRuta'
import { MenuMando } from './MenuMando'

/** Espacio Mando (computadora primero; también se ve bien en celular). */
export function LayoutMando() {
  const titulo = useTituloRuta('Mando')
  return (
    <div className="min-h-dvh bg-costal text-tinta lg:flex">
      <title>{`${titulo} · Mando · MurlotApp`}</title>
      <SaltarAlContenido />
      <MenuMando />
      <div className="flex min-w-0 flex-1 flex-col">
        <Encabezado titulo={titulo} />
        <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 p-4 focus:outline-none lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
