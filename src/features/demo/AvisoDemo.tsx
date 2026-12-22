import { useEffect, useRef, useState } from 'react'
import { useInRouterContext, useLocation } from 'react-router'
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
 * Aviso del modo demostración (docs/TECNICO-PILOTO.md §10): barra discreta color yema, siempre
 * arriba en Centros, Mando y las pantallas de acceso. Solo se monta cuando `useModoDemo()` es true.
 */
export function AvisoDemo({ explicacionAparte }: PropsAviso = {}) {
  const propio = useExplicacionDemo()
  const control = explicacionAparte ?? propio
  const enRouter = useInRouterContext()
  const cedida = useDemoCedida()
  return (
    <section aria-label="Modo demostración" className="border-b border-yema-texto/25 bg-yema text-yema-texto">
      {enRouter ? <CerrarAlNavegar cerrar={control.cerrar} /> : null}
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-x-2 px-4">
        <p className="inline-flex min-w-0 items-center gap-2 text-base font-semibold">
          <IconoDemo className="size-5 shrink-0" />
          {/* En celular, una sola línea corta para no robar pantalla; el texto completo en pantallas anchas. */}
          <span className="sm:hidden">Demostración · datos inventados</span>
          <span className="hidden sm:inline">Modo demostración · datos inventados, guardados solo en este dispositivo</span>
        </p>
        <button
          type="button"
          onClick={control.alternar}
          aria-expanded={control.abierto}
          aria-controls={control.id}
          className="min-h-12 shrink-0 rounded-lg px-2 text-base font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          {control.abierto ? 'Cerrar' : 'Qué es esto'}
        </button>
      </div>
      {cedida ? (
        <div role="alert" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 px-4 pb-2">
          <p className="text-base font-semibold">Abriste la demostración en otra pestaña. Recarga esta para seguir aquí.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-12 rounded-lg px-2 text-base font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            Recargar
          </button>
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
      className={aparte ? 'border-b border-yema-texto/25 bg-yema text-yema-texto' : undefined}
    >
      <div className="mx-auto max-w-6xl px-4 pb-3 text-base">
        <p className={aparte ? 'pt-2' : undefined}>
          Es una copia de prueba de MurlotApp para conocerla sin riesgo. Las personas, centros, parvadas y rutinas son
          inventados: nada es información real.
        </p>
        <p className="mt-2">
          Lo que captures se guarda solo en este dispositivo y no se envía a nadie. Puedes entrar como distintas
          personas para ver qué le toca a cada rol y, cuando quieras, reiniciar los datos desde Más (en Centros) o
          desde el menú del Mando.
        </p>
      </div>
    </div>
  )
}
