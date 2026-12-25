import { useState } from 'react'
import { Outlet } from 'react-router'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { useFocoAlNavegar } from '../../lib/useFocoAlNavegar'
import { ContextoPantalla, type DatosPantalla } from '../../lib/usePantalla'
import { useManejoRuta } from '../../lib/useTituloRuta'
import { AvisoContrasenaCambiada } from '../acceso/AvisoContrasenaCambiada'
import { AvisoDemo } from '../demo/AvisoDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { Recorrido } from '../recorrido/Recorrido'
import { MenuMando } from './MenuMando'

/** Espacio Mando (computadora primero; también se ve bien en celular). */
export function LayoutMando() {
  const manejo = useManejoRuta()
  const [pantalla, setPantalla] = useState<DatosPantalla | null>(null)
  const titulo = pantalla?.titulo ?? manejo.titulo ?? 'Mando'
  const tituloPropio = pantalla?.tituloPropio ?? manejo.tituloPropio ?? false
  const contenido = useFocoAlNavegar()
  const modoDemo = useModoDemo()
  return (
    <div className="flex min-h-dvh flex-col bg-costal print:block print:min-h-0 print:bg-white pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-tinta">
      <title>{`${titulo} · Mando · MurlotApp`}</title>
      <SaltarAlContenido />
      {/* SUPUESTO: en el Mando el aviso va arriba y se desplaza con la página (el menú ya es fijo). */}
      {modoDemo ? (
        <div className="print:hidden">
          <AvisoDemo />
        </div>
      ) : null}
      <div className="flex-1 lg:flex print:block">
        <MenuMando />
        <main
          ref={contenido}
          id="contenido"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 pt-5 pb-10 focus:outline-none lg:px-10 lg:pt-8 print:max-w-none print:p-0"
        >
          <div className="print:hidden">
            <AvisoContrasenaCambiada />
          </div>
          {/* Con la letra al doble, la palabra más larga del menú («Administración») todavía cabe en un celular. */}
          {tituloPropio ? null : <h1 className="mb-5 text-[min(1.875rem,10.4vw)] leading-tight lg:text-4xl">{titulo}</h1>}
          <ContextoPantalla value={setPantalla}>
            <Outlet />
          </ContextoPantalla>
        </main>
      </div>
      <Recorrido espacio="mando" />
    </div>
  )
}
