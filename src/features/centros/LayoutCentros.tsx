import { useEffect, useRef, useState } from 'react'
import { Outlet } from 'react-router'
import { FranjaConexion } from '../../components/BarraConexion'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { useInformeAdelantado } from '../../lib/offline/informe'
import { detenerSincronizacion, iniciarSincronizacion, reanudarEnvios } from '../../lib/offline/sincronizar'
import { useEstadoCola } from '../../lib/offline/useEstadoCola'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useFocoAlNavegar } from '../../lib/useFocoAlNavegar'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { ContextoPantalla, type DatosPantalla } from '../../lib/usePantalla'
import { useRegreso } from '../../lib/useRegreso'
import { useManejoRuta } from '../../lib/useTituloRuta'
import { AvisoAccesoEnPausa, DetalleAccesoEnPausa } from '../acceso/AvisoAccesoEnPausa'
import { AvisoContrasenaCambiada } from '../acceso/AvisoContrasenaCambiada'
import { AvisoDemo, ExplicacionDemo } from '../demo/AvisoDemo'
import { useExplicacionDemo } from '../demo/explicacionDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { Recorrido } from '../recorrido/Recorrido'
import { BarraInferior } from './BarraInferior'
import { BarraSuperior } from './BarraSuperior'
import { ROLES_VEN_INFORME } from './permisosCentros'

/**
 * Espacio Centros (celular): una sola barra arriba (sello, centro y conexión, o flecha y título) y las
 * secciones abajo. El título de cada pantalla es un solo h1: en la barra si tiene flecha, o en el contenido.
 */
export function LayoutCentros() {
  const manejo = useManejoRuta()
  const regreso = useRegreso()
  const [pantalla, setPantalla] = useState<DatosPantalla | null>(null)
  const titulo = pantalla?.titulo ?? manejo.titulo ?? 'Centros'
  const tituloPropio = pantalla?.tituloPropio ?? manejo.tituloPropio ?? false
  const contenido = useFocoAlNavegar()
  const barra = useRef<HTMLDivElement>(null)
  useMargenBarra(barra)
  const modoDemo = useModoDemo()
  const explicacionDemo = useExplicacionDemo()
  const { sesion, estadoAcceso, roles, centroActivo } = useSesion()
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
  useInformeAdelantado(tieneAlgunRol(roles, ROLES_VEN_INFORME) ? (centroActivo?.id ?? null) : null)
  return (
    <div className="flex min-h-dvh flex-col bg-costal print:block print:min-h-0 print:bg-white pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-tinta">
      <title>{`${titulo} · MurlotApp`}</title>
      <SaltarAlContenido />
      {/* Fija arriba: la conexión y los pendientes por enviar se ven aunque se baje en la página (docs/05 §2.4).
          SUPUESTO: con el celular acostado (menos de 416 px de alto) no se fija; no dejaría lugar para capturar.
          Tampoco con letra tan grande que tapa el formulario (`data-alta`, ver `useMargenBarra`). */}
      <div ref={barra} className="sticky top-0 z-30 data-alta:static data-alta:z-auto [@media(max-height:26rem)]:static [@media(max-height:26rem)]:z-auto print:hidden">
        {/* En la franja fija solo va la línea corta del aviso; la explicación va abajo y se desplaza con la página. */}
        {modoDemo ? <AvisoDemo explicacionAparte={explicacionDemo} /> : null}
        <BarraSuperior titulo={titulo} regreso={regreso} cola={cola} estado={pantalla?.estado} tono={pantalla?.tono} />
        <FranjaConexion porEnviar={cola.porEnviar} conError={cola.conError} enviando={cola.enviando} />
        <AvisoAccesoEnPausa />
      </div>
      <div className="print:hidden">
        <DetalleAccesoEnPausa />
        {modoDemo ? <ExplicacionDemo control={explicacionDemo} aparte /> : null}
      </div>
      <main
        ref={contenido}
        id="contenido"
        tabIndex={-1}
        className={`mx-auto w-full max-w-xl flex-1 px-4 pt-4 focus:outline-none print:max-w-none print:p-0 ${manejo.sinBarra ? 'pb-8' : 'pb-28'}`}
      >
        <div className="print:hidden">
          <AvisoContrasenaCambiada />
        </div>
        {regreso || tituloPropio ? null : <h1 className="mb-4 text-[1.75rem]">{titulo}</h1>}
        <ContextoPantalla value={setPantalla}>
          <Outlet />
        </ContextoPantalla>
      </main>
      {manejo.sinBarra ? null : <BarraInferior />}
      <Recorrido espacio="centros" />
    </div>
  )
}
