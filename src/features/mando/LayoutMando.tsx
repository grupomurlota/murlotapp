import { Outlet } from 'react-router'
import { Encabezado } from '../../components/Encabezado'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { useTituloRuta } from '../../lib/useTituloRuta'
import { AvisoDemo } from '../demo/AvisoDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { MenuMando } from './MenuMando'

/** Espacio Mando (computadora primero; también se ve bien en celular). */
export function LayoutMando() {
  const titulo = useTituloRuta('Mando')
  const modoDemo = useModoDemo()
  return (
    <div className="flex min-h-dvh flex-col bg-costal text-tinta">
      <title>{`${titulo} · Mando · MurlotApp`}</title>
      <SaltarAlContenido />
      {/* SUPUESTO: en el Mando el aviso va arriba y se desplaza con la página (el menú ya es fijo). */}
      {modoDemo ? <AvisoDemo /> : null}
      <div className="flex-1 lg:flex">
        <MenuMando />
        <div className="flex min-w-0 flex-1 flex-col">
          <Encabezado titulo={titulo} />
          <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 p-4 focus:outline-none lg:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
