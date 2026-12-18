import { useEffect, useId, useRef, useState } from 'react'
import { Boton } from '../../components/Boton'
import { AvisoError } from '../acceso/AvisoError'
import { borrarDatosLocalesDeLaApp } from './borrarDatosLocales'

interface Props {
  /** Dentro del menú color noche del Mando (texto blanco). */
  enMenu?: boolean
  /** Para pruebas: qué hacer después de reiniciar. Por omisión, recarga la página. */
  recargar?: () => void
}

const CLASE_MENU =
  'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-base font-semibold text-white hover:bg-white/10 ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-yema'

/** Flechas en círculo: volver a empezar. */
function IconoReiniciar({ className = 'size-5' }: { className?: string }) {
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
      <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
    </svg>
  )
}

/** En el menú color noche, el anillo de foco va en yema: el de tinta no se distingue (WCAG 1.4.11). */
// Con «!»: el botón común ya trae focus-visible:outline-tinta y el orden del CSS no debe decidir.
const FOCO_EN_MENU = 'focus-visible:outline-yema!'

/**
 * «Reiniciar datos de demostración» (solo en modo demostración): pide confirmación, borra lo que la
 * app guarda en el celular (caché y cola de Dexie, perfil y centro activo) y la base local, que se
 * vuelve a crear con los datos inventados de inicio (`reiniciarDemo` de baseLocal), y recarga la app.
 */
export function BotonReiniciarDemo({ enMenu = false, recargar = () => window.location.reload() }: Props) {
  const [confirmando, setConfirmando] = useState(false)
  const [reiniciando, setReiniciando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const idPregunta = useId()
  const pregunta = useRef<HTMLParagraphElement>(null)

  // Al abrir la confirmación, el lector de pantalla y el teclado van a la pregunta.
  useEffect(() => {
    if (confirmando) pregunta.current?.focus()
  }, [confirmando])

  async function reiniciar() {
    setReiniciando(true)
    setError(null)
    try {
      // Primero la caché y la cola de la app: si eso falla, la base de demostración queda intacta.
      await borrarDatosLocalesDeLaApp()
      // Import dinámico: la base local no entra en el paquete principal.
      const { reiniciarDemo } = await import('../../lib/demo/baseLocal')
      await reiniciarDemo()
      recargar()
    } catch {
      setError(
        'No se pudieron reiniciar los datos. Cierra las otras pestañas o ventanas de MurlotApp, ábrela de nuevo e intenta otra vez.',
      )
      setReiniciando(false)
    }
  }

  if (!confirmando) {
    return enMenu ? (
      <button type="button" onClick={() => setConfirmando(true)} className={CLASE_MENU}>
        <IconoReiniciar className="size-6 shrink-0" />
        <span>Reiniciar datos de demostración</span>
      </button>
    ) : (
      <Boton variante="secundario" ancho onClick={() => setConfirmando(true)}>
        <IconoReiniciar />
        Reiniciar datos de demostración
      </Boton>
    )
  }

  return (
    <div
      role="group"
      aria-labelledby={idPregunta}
      className={`flex flex-col gap-3 rounded-xl border-2 p-3 ${enMenu ? 'border-white/60 text-white' : 'border-granate bg-white text-tinta'}`}
    >
      <p id={idPregunta} ref={pregunta} tabIndex={-1} className="text-base font-semibold focus:outline-none">
        ¿Reiniciar los datos de demostración?
      </p>
      <p className="text-base">
        Se borra lo que capturaste en este dispositivo y vuelven los datos inventados del inicio. Después eliges otra vez con quién entrar.
      </p>
      <AvisoError mensaje={error} />
      <Boton
        variante="peligro"
        ancho
        className={enMenu ? FOCO_EN_MENU : ''}
        onClick={() => void reiniciar()}
        disabled={reiniciando}
      >
        {reiniciando ? 'Reiniciando…' : 'Sí, reiniciar'}
      </Boton>
      <Boton
        variante="secundario"
        ancho
        className={enMenu ? FOCO_EN_MENU : ''}
        onClick={() => {
          setConfirmando(false)
          setError(null)
        }}
        disabled={reiniciando}
      >
        Cancelar
      </Boton>
    </div>
  )
}
