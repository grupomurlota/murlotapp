import { useRef, useState } from 'react'
import { Link, Outlet } from 'react-router'
import { Icono } from '../../components/Icono'
import { SaltarAlContenido } from '../../components/SaltarAlContenido'
import { m, t } from '../../lib/idioma/idioma'
import { ContextoAvisos } from '../../lib/offline/avisos'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useFocoAlNavegar } from '../../lib/useFocoAlNavegar'
import { useMargenBarra } from '../../lib/useMargenBarra'
import { ContextoPantalla, type DatosPantalla } from '../../lib/usePantalla'
import { useRegreso } from '../../lib/useRegreso'
import { useManejoRuta } from '../../lib/useTituloRuta'
import { AvisoContrasenaCambiada } from '../acceso/AvisoContrasenaCambiada'
import { Campana } from '../avisos/Campana'
import { AvisoDemo } from '../demo/AvisoDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { Recorrido } from '../recorrido/Recorrido'
import { ContextoOtrasConAvisos, useBandejaPortal, useOtrasConAvisos } from './avisosPortal'
import { BarraPortal } from './BarraPortal'
import { usePortal } from './contextoPortal'
import { ContextoIncidencias, useIncidenciasPortal } from './incidenciasPortal'

/**
 * Portal de clientes (celular primero), con el mismo orden que Centros: arriba el sello y la organización, o la
 * flecha y el título de una pantalla interior; abajo, las secciones. Lee `handle` de la ruta igual que Centros.
 * El título de la ruta se traduce aquí; el que pone una pantalla con `usePantalla` ya viene en su idioma.
 * Quien tiene varias organizaciones cambia de una a otra desde su nombre. También como en Centros, la campana de avisos va en las secciones y no en las pantallas con flecha.
 */
export function LayoutPortal() {
  const manejo = useManejoRuta()
  const regreso = useRegreso()
  const { organizacion, organizaciones } = usePortal()
  const [pantalla, setPantalla] = useState<DatosPantalla | null>(null)
  const titulo = pantalla?.titulo ?? t(manejo.titulo ?? m('Portal'))
  const tituloPropio = pantalla?.tituloPropio ?? manejo.tituloPropio ?? false
  const contenido = useFocoAlNavegar()
  const barra = useRef<HTMLDivElement>(null)
  useMargenBarra(barra)
  const enLinea = useEnLinea()
  const incidencias = useIncidenciasPortal()
  const avisos = useBandejaPortal()
  const otras = useOtrasConAvisos()
  const modoDemo = useModoDemo()
  return (
    <div className="flex min-h-dvh flex-col bg-costal print:block print:min-h-0 print:bg-white pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-tinta">
      <title>{`${titulo} · MurlotApp`}</title>
      <SaltarAlContenido />
      {modoDemo ? (
        <div className="print:hidden">
          <AvisoDemo />
        </div>
      ) : null}
      <div ref={barra} className="sticky top-0 z-30 data-alta:static data-alta:z-auto [@media(max-height:26rem)]:static [@media(max-height:26rem)]:z-auto print:hidden">
        <header className="border-b-2 border-noche bg-costal">
          <div className={`mx-auto flex min-h-[3.375rem] max-w-xl items-center pr-4 ${regreso ? 'gap-x-1 pl-1' : 'gap-x-2.5 pl-4'}`}>
            {regreso ? (
              <>
                <Link
                  to={regreso.a}
                  onClick={regreso.onClick}
                  aria-label={t('Volver a {nombre}', { nombre: t(regreso.nombre) })}
                  className="inline-flex size-12 shrink-0 items-center justify-center text-noche focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta"
                >
                  <Icono nombre="atras" className="size-6" />
                </Link>
                <h1 className="line-clamp-2 min-w-0 text-[min(1.1875rem,8vw)] leading-[1.1] break-words">{titulo}</h1>
              </>
            ) : (
              <>
                <img src="/marca/sello.png" alt="Grupo Murlota" width={36} height={36} className="size-[min(2.25rem,48px)] shrink-0" />
                {organizaciones.length > 1 ? (
                  <Link
                    to="/portal/cuenta"
                    className="flex min-h-12 min-w-0 flex-col justify-center py-1 text-base leading-tight text-tinta no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta"
                  >
                    <span className="line-clamp-2 font-bold wrap-anywhere">{organizacion.nombre}</span>{' '}
                    <span className="text-enlace underline">
                      {t('Cambiar')} <span className="sr-only">{t('de organización')}</span>
                    </span>
                  </Link>
                ) : (
                  <p className="line-clamp-2 my-1 min-w-0 text-base leading-tight font-bold wrap-anywhere">{organizacion.nombre}</p>
                )}
                <span data-recorrido="portal-campana" className="ml-auto shrink-0 empty:hidden">
                  <ContextoAvisos value={avisos}>
                    <Campana a="/portal/avisos" className="text-noche focus-visible:outline-tinta" />
                  </ContextoAvisos>
                </span>
              </>
            )}
          </div>
        </header>
        {/* La región siempre está: así se anuncia cuando se va la señal. */}
        <div role="status">
          {enLinea ? null : (
            <div className="bg-noche text-white">
              <p className="mx-auto max-w-xl px-4 py-2 text-base leading-snug">
                <span className="font-bold">{t('Sin señal.')}</span> {t('Puede faltar lo más reciente.')}
              </p>
            </div>
          )}
        </div>
      </div>
      <main
        ref={contenido}
        id="contenido"
        tabIndex={-1}
        className={`mx-auto w-full max-w-xl flex-1 px-4 pt-4 focus:outline-none print:max-w-none print:p-0 ${manejo.sinBarra ? 'pb-8' : 'pb-28'}`}
      >
        <div className="print:hidden">
          <AvisoContrasenaCambiada usted />
        </div>
        {regreso || tituloPropio ? null : <h1 className="mb-4 text-[1.75rem]">{titulo}</h1>}
        <ContextoPantalla value={setPantalla}>
          <ContextoIncidencias value={incidencias}>
            <ContextoAvisos value={avisos}>
              <ContextoOtrasConAvisos value={otras}>
                <Outlet />
              </ContextoOtrasConAvisos>
            </ContextoAvisos>
          </ContextoIncidencias>
        </ContextoPantalla>
      </main>
      {manejo.sinBarra ? null : (
        <ContextoIncidencias value={incidencias}>
          <BarraPortal />
        </ContextoIncidencias>
      )}
      <Recorrido espacio="portal" tipo={organizacion.tipo} />
    </div>
  )
}
