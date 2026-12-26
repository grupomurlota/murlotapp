import { useEffect, useRef, useState } from 'react'
import { useInRouterContext, useLocation } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { t } from '../../lib/idioma/idioma'
import { useExplicacionDemo, type ControlExplicacionDemo } from './explicacionDemo'

/** Matraz: «prueba, no es de verdad». Propio de este aviso (el color nunca va solo). */
function IconoDemo({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" />
      <path d="M7.5 15h9" />
    </svg>
  )
}

/** Evento que lanza baseLocal.ts cuando esta pestaña cede la base de demostración a otra (EVENTO_DEMO_CEDIDA). */
const EVENTO_DEMO_CEDIDA = 'murlotapp-demo-cedida'

/** Cierra la explicación al cambiar de pantalla: el layout no se desmonta al navegar. */
function CerrarAlNavegar({ cerrar }: { cerrar: () => void }) {
  const { pathname } = useLocation()
  const anterior = useRef(pathname)
  useEffect(() => {
    if (anterior.current === pathname) return
    anterior.current = pathname
    cerrar()
  }, [pathname, cerrar])
  return null
}

/** ¿Otra pestaña tomó la base de demostración? Entonces esta ya no la usa hasta recargar. */
function useDemoCedida(): boolean {
  const [cedida, setCedida] = useState(false)
  useEffect(() => {
    const alCeder = () => setCedida(true)
    globalThis.addEventListener?.(EVENTO_DEMO_CEDIDA, alCeder)
    return () => globalThis.removeEventListener?.(EVENTO_DEMO_CEDIDA, alCeder)
  }, [])
  return cedida
}

interface PropsAviso {
  /**
   * Cuando el aviso va en una franja fija (Centros), la explicación se muestra aparte, fuera de la
   * franja (con `ExplicacionDemo`), para que no tape la pantalla. Sin esto, va debajo del aviso.
   */
  explicacionAparte?: ControlExplicacionDemo
}

/**
 * Aviso del modo demostración (docs/TECNICO-PILOTO.md §10): una sola línea, neutra (el amarillo es
 * solo del botón principal), siempre arriba en Centros, Mando, el portal y las pantallas de acceso: por eso va
 * sin «tú» ni «usted». Solo se monta cuando `useModoDemo()` es true.
 */
export function AvisoDemo({ explicacionAparte }: PropsAviso = {}) {
  const propio = useExplicacionDemo()
  const control = explicacionAparte ?? propio
  const enRouter = useInRouterContext()
  const cedida = useDemoCedida()
  return (
    <section aria-label={t('Modo demostración')} className="border-b-2 border-linea bg-costal text-tinta">
      {enRouter ? <CerrarAlNavegar cerrar={control.cerrar} /> : null}
      {/* Con letra grande no caben los dos en un renglón: el enlace baja en lugar de encimarse. */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 px-4">
        <p className="inline-flex min-w-0 items-center gap-2 text-base leading-tight text-tinta-2">
          <IconoDemo className="size-5 shrink-0" />
          {/* En celular, lo indispensable en una sola línea (cabe a 320 px); el texto completo en pantallas anchas. */}
          <span className="sm:hidden">{t('Datos inventados')}</span>
          <span className="hidden sm:inline">{t('Modo demostración: datos inventados, guardados solo en este dispositivo')}</span>
        </p>
        <Boton variante="enlace" className="shrink-0 justify-end" onClick={control.alternar} aria-expanded={control.abierto} aria-controls={control.id}>
          {control.abierto ? t('Cerrar') : t('Qué es esto')}
        </Boton>
      </div>
      {cedida ? (
        <div role="alert" className="mx-auto max-w-6xl px-4 pb-3">
          <Aviso
            tipo="atencion"
            accion={
              <Boton variante="enlace" onClick={() => window.location.reload()}>
                {t('Recargar')}
              </Boton>
            }
          >
            {t('La demostración se abrió en otra pestaña. Para seguir aquí hay que recargar esta.')}
          </Aviso>
        </div>
      ) : null}
      {explicacionAparte ? null : <ExplicacionDemo control={control} />}
    </section>
  )
}

/** El texto de «Qué es esto». Con `aparte`, lleva su propio fondo y borde (fuera del aviso). */
export function ExplicacionDemo({ control, aparte = false }: { control: ControlExplicacionDemo; aparte?: boolean }) {
  return (
    <div
      id={control.id}
      hidden={!control.abierto}
      className={aparte ? 'border-b-2 border-linea bg-costal text-tinta' : undefined}
    >
      <div className="mx-auto max-w-6xl px-4 pb-4 text-base *:max-w-prose">
        <p className={aparte ? 'pt-3' : 'pt-1'}>
          {t('Es una copia de prueba de MurlotApp para conocerla sin riesgo. Las personas, centros, parvadas y rutinas son inventados: nada es información real.')}
        </p>
        <p className="mt-2">
          {t(
            'Lo que se captura se guarda solo en este dispositivo y no se envía a nadie. Se puede entrar como distintas personas para ver qué le toca a cada rol, y reiniciar los datos desde Más (en Centros) o desde el menú del Mando.',
          )}
        </p>
      </div>
    </div>
  )
}
