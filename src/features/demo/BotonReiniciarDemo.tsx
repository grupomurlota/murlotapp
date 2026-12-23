import { useRef, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Confirmar } from '../../components/Confirmar'
import { borrarDatosLocalesDeLaApp } from './borrarDatosLocales'

interface Props {
  /** Dentro del menú color noche del Mando (texto blanco). */
  enMenu?: boolean
  /** Para pruebas: qué hacer después de reiniciar. Por omisión, recarga la página. */
  recargar?: () => void
}

const CLASE_MENU =
  'flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left text-[1.0625rem] leading-tight font-semibold text-white hover:bg-white/10 ' +
  'focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-white'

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

/**
 * «Reiniciar datos de demostración» (solo en modo demostración): pide confirmación, borra lo que la
 * app guarda en el celular (caché y cola de Dexie, perfil y centro activo) y la base local, que se
 * vuelve a crear con los datos inventados de inicio (`reiniciarDemo` de baseLocal), y recarga la app.
 */
export function BotonReiniciarDemo({ enMenu = false, recargar = () => window.location.reload() }: Props) {
  const [confirmando, setConfirmando] = useState(false)
  const [reiniciando, setReiniciando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Al cancelar, el foco regresa aquí (lo lleva `Confirmar`).
  const disparador = useRef<HTMLButtonElement>(null)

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
      <button ref={disparador} type="button" onClick={() => setConfirmando(true)} className={CLASE_MENU}>
        <IconoReiniciar className="size-6 shrink-0" />
        <span>Reiniciar datos de demostración</span>
      </button>
    ) : (
      <Boton ref={disparador} variante="secundario" ancho onClick={() => setConfirmando(true)}>
        <IconoReiniciar />
        Reiniciar datos de demostración
      </Boton>
    )
  }

  const confirmacion = (
    <Confirmar
      pregunta="¿Reiniciar los datos de demostración?"
      textoConfirmar="Sí, reiniciar"
      ocupado={reiniciando}
      textoOcupado="Reiniciando…"
      error={error}
      disparador={disparador}
      alConfirmar={() => void reiniciar()}
      alCancelar={() => {
        setConfirmando(false)
        setError(null)
      }}
    >
      Se borra lo que capturaste en este dispositivo y vuelven los datos inventados del inicio. Después eliges otra vez con quién
      entrar.
    </Confirmar>
  )
  // En el menú color noche va sobre costal: ahí se distinguen el rojo y el anillo de foco (WCAG 1.4.11).
  return enMenu ? <div className="bg-costal p-1.5">{confirmacion}</div> : confirmacion
}
