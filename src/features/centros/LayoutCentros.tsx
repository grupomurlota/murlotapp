import { useEffect } from 'react'
import { Outlet } from 'react-router'
import { BarraConexion } from '../../components/BarraConexion'
import { Encabezado } from '../../components/Encabezado'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { detenerSincronizacion, iniciarSincronizacion, reanudarEnvios } from '../../lib/offline/sincronizar'
import { useEstadoCola } from '../../lib/offline/useEstadoCola'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useTituloRuta } from '../../lib/useTituloRuta'
import { AvisoAccesoEnPausa, DetalleAccesoEnPausa } from '../acceso/AvisoAccesoEnPausa'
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
  const { sesion, estadoAcceso } = useSesion()
  const personaId = sesion?.user?.id ?? null
  const cola = useEstadoCola(personaId)
  // Envío automático de lo guardado sin señal: se arranca al entrar al espacio Centros y se detiene
  // al salir de él (por ejemplo, al cerrar sesión). El motor solo manda lo de quien tiene la sesión.
  useEffect(() => {
    iniciarSincronizacion()
    return () => detenerSincronizacion()
  }, [])
  // Al abrir Centros, al entrar otra persona (o volver la misma) y cuando la cuenta vuelve a estar
  // activa, se envía ya lo suyo que quedó esperando.
  const cuentaActiva = estadoAcceso?.estado === 'activa'
  useEffect(() => {
    if (personaId) void reanudarEnvios()
  }, [personaId])
  useEffect(() => {
    if (cuentaActiva) void reanudarEnvios()
  }, [cuentaActiva])
  return (
    <div className="flex min-h-dvh flex-col bg-costal text-tinta">
      <title>{`${titulo} · MurlotApp`}</title>
      <SaltarAlContenido />
      {/* Fija arriba: la conexión y los pendientes por enviar se ven aunque se baje en la página (docs/05 §2.4). */}
      <div className="sticky top-0 z-30">
        {/* En la franja fija solo va la línea corta del aviso; la explicación va abajo y se desplaza con la página. */}
        {modoDemo ? <AvisoDemo explicacionAparte={explicacionDemo} /> : null}
        {/* Tocarla lleva a Pendientes por enviar. */}
        <BarraConexion porEnviar={cola.porEnviar} conError={cola.conError} enviando={cola.enviando} a="/centros/pendientes" />
        <AvisoAccesoEnPausa />
      </div>
      <DetalleAccesoEnPausa />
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
