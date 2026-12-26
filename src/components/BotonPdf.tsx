import { useEffect, useId, useRef, useState } from 'react'
import { t } from '../lib/idioma/idioma'
import { Boton } from './Boton'
import { MensajeCampo } from './MensajeCampo'
import { clasesBoton, type TamanoBoton } from './estilosBoton'

interface Props {
  /** Título del documento: nombra el archivo y se lee en voz alta junto a «Leer». */
  titulo: string
  obtener: () => Promise<Blob>
  tamano?: TamanoBoton
  /** Habla de «usted» (portal). */
  usted?: boolean
}

/**
 * SUPUESTO: en un iPhone con la app instalada, un archivo local no se abre en otra ventana; ahí se muestra con
 * el menú de compartir del sistema.
 */
function vaPorCompartir(pdf: File): boolean {
  return (navigator as { standalone?: boolean }).standalone === true && typeof navigator.canShare === 'function' && navigator.canShare({ files: [pdf] })
}

/** Falso si el celular pide otro toque. Cerrar el menú sin elegir no es una falla. */
async function compartir(pdf: File): Promise<boolean> {
  try {
    await navigator.share({ files: [pdf] })
    return true
  } catch (e) {
    return (e as Error).name === 'AbortError'
  }
}

/**
 * «Leer»: baja el PDF y lo abre fuera de la app. Si tardó en bajar, el navegador ya no deja abrirlo solo: el
 * botón se vuelve un enlace para tocarlo otra vez.
 */
export function BotonPdf({ titulo, obtener, tamano = 'normal', usted = false }: Props) {
  const id = useId()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(false)
  const [listo, setListo] = useState<{ pdf: File; url: string } | null>(null)
  const enlace = useRef<HTMLAnchorElement>(null)
  const montado = useRef(false)

  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])
  useEffect(() => {
    if (!listo) return
    enlace.current?.focus()
    return () => soltar(listo.url)
  }, [listo])

  async function abrir() {
    setOcupado(true)
    setError(false)
    try {
      const pdf = new File([await obtener()], `${titulo.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`, { type: 'application/pdf' })
      // Ya está en otra pantalla: no se le abre encima.
      if (!montado.current) return
      if (vaPorCompartir(pdf) && (await compartir(pdf))) return
      const url = URL.createObjectURL(pdf)
      if (!vaPorCompartir(pdf) && window.open(url, '_blank')) soltar(url)
      else setListo({ pdf, url })
    } catch {
      setError(true)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start">
      {listo ? (
        <a
          ref={enlace}
          href={listo.url}
          target="_blank"
          rel="noreferrer"
          className={clasesBoton({ variante: 'enlace', tamano })}
          onClick={(e) => {
            if (!vaPorCompartir(listo.pdf)) return
            e.preventDefault()
            void compartir(listo.pdf)
          }}
        >
          <span>
            {t('Ya está listo. Abrir')} <span className="sr-only">{titulo}</span>
          </span>
        </a>
      ) : (
        <Boton variante="enlace" tamano={tamano} ocupado={ocupado} textoOcupado={t('Abriendo…')} onClick={() => void abrir()}>
          <span>
            {t('Leer')} <span className="sr-only">{titulo}</span>
          </span>
        </Boton>
      )}
      <MensajeCampo
        id={`${id}-error`}
        tipo="error"
        tamano={tamano}
        mensajes={error ? [usted ? t('No pudimos abrirlo. Revise su señal e intente otra vez.') : 'No pudimos abrirlo. Revisa tu señal e intenta otra vez.'] : []}
      />
    </div>
  )
}

/** La otra ventana todavía lo está leyendo al terminar el toque. */
function soltar(url: string): void {
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
