import { Outlet } from 'react-router'
import { BarraConexion } from '../../components/BarraConexion'
import { Encabezado } from '../../components/Encabezado'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { useTituloRuta } from '../../lib/useTituloRuta'
import { AvisoDemo, ExplicacionDemo } from '../demo/AvisoDemo'
import { useExplicacionDemo } from '../demo/explicacionDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { BarraInferior } from './BarraInferior'
import { SelectorCentro } from './SelectorCentro'

/** Espacio Centros (celular): conexión siempre visible, encabezado, centro activo y barra inferior. */
export function LayoutCentros() {
  const titulo = useTituloRuta('Centros')
  const modoDemo = useModoDemo()
  const explicacionDemo = useExplicacionDemo()
  return (
    <div className="flex min-h-dvh flex-col bg-costal text-tinta">
      <title>{`${titulo} · MurlotApp`}</title>
      <SaltarAlContenido />
      {/* Fija arriba: la conexión y los pendientes por enviar se ven aunque se baje en la página (docs/05 §2.4). */}
      <div className="sticky top-0 z-30">
        {/* En la franja fija solo va la línea corta del aviso; la explicación va abajo y se desplaza con la página. */}
        {modoDemo ? <AvisoDemo explicacionAparte={explicacionDemo} /> : null}
        {/* SUPUESTO: 0 por enviar hasta que el bloque 2 conecte la cola sin señal. */}
        <BarraConexion porEnviar={0} />
      </div>
      {modoDemo ? <ExplicacionDemo control={explicacionDemo} aparte /> : null}
      <Encabezado titulo={titulo} />
      <SelectorCentro />
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-xl flex-1 px-4 pb-28 pt-4 focus:outline-none">
        <Outlet />
      </main>
      <BarraInferior />
    </div>
  )
}
