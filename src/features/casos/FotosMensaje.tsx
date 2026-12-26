import { useCallback, useEffect, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react'
import { Boton } from '../../components/Boton'
import { Giro } from '../../components/Giro'
import { Icono } from '../../components/Icono'
import { MensajeCampo } from '../../components/MensajeCampo'
import { clasesBoton } from '../../components/estilosBoton'
import { MAXIMO_FOTOS } from '../../lib/dominio/casos'
import { m, t } from '../../lib/idioma/idioma'
import { comprimirFoto } from '../../lib/offline/fotos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { nuevoId } from '../centros/captura/logica'
import type { FotoNueva } from './enviar'

interface Props {
  id: string
  fotos: FotoNueva[]
  onCambio: Dispatch<SetStateAction<FotoNueva[]>>
  /** Cuántas ya están guardadas: también cuentan para el máximo. */
  guardadas?: number
  /** Lo lleva quien la usa: mientras una foto se prepara no se debe enviar ni avanzar. */
  procesando: boolean
  onProcesando: (procesando: boolean) => void
}

/**
 * Hasta tres fotos de la cámara o de la galería, para un mensaje que lee el cliente. Todas se redibujan; la que no se
 * puede redibujar no se agrega. Los textos no dicen «tú» ni «usted»: la usan el portal y el equipo.
 */
export function FotosMensaje({ id, fotos, onCambio, guardadas = 0, procesando, onProcesando }: Props) {
  const [eligiendo, setEligiendo] = useState(false)
  /** En español; se traduce al pintarlo. */
  const [fallo, setFallo] = useState<string | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  useSinGuardar(eligiendo || procesando)
  const caben = MAXIMO_FOTOS - guardadas - fotos.length

  // Cerrar la cámara sin tomar foto solo se sabe por el aviso `cancel` del navegador.
  useEffect(() => {
    const control = entrada.current
    const alCancelar = () => setEligiendo(false)
    control?.addEventListener('cancel', alCancelar)
    return () => control?.removeEventListener('cancel', alCancelar)
  }, [])

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivos = [...(e.target.files ?? [])]
    e.target.value = ''
    setEligiendo(false)
    if (archivos.length === 0) return
    onProcesando(true)
    setFallo(archivos.length > caben ? m('Solo caben {n} fotos. Las demás no se agregaron.') : null)
    try {
      for (const archivo of archivos.slice(0, caben)) {
        const blob = await comprimirFoto(archivo, { exigirRedibujo: true })
        onCambio((antes) => [...antes, { id: nuevoId(), blob }])
      }
    } catch {
      setFallo(m('Esa foto no se pudo usar. Se puede tomar otra vez o elegir otra.'))
    } finally {
      onProcesando(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {fotos.length > 0 ? (
        <ul role="list" aria-label={t('Fotos agregadas')} className="flex flex-wrap gap-3">
          {fotos.map((f, i) => (
            <li key={f.id} className="flex w-28 flex-col">
              <Miniatura blob={f.blob} alt={t('Foto {n}', { n: i + 1 })} />
              <Boton
                variante="enlace"
                disabled={procesando}
                onClick={() => {
                  onCambio((antes) => antes.filter((x) => x.id !== f.id))
                  setFallo(null)
                  entrada.current?.focus()
                }}
              >
                {t('Quitar')} <span className="sr-only">{t('foto {n}', { n: i + 1 })}</span>
              </Boton>
            </li>
          ))}
        </ul>
      ) : null}
      {/* Con las tres puestas el control se queda, deshabilitado, para decir por qué ya no se puede. */}
      <label
        className={`relative has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${
          caben > 0 ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
        } ${clasesBoton({ variante: 'secundario', tamano: 'captura', ancho: true, ocupado: procesando })}`}
      >
        <input
          ref={entrada}
          id={id}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          disabled={procesando || caben <= 0}
          onClick={() => setEligiendo(true)}
          onChange={(e) => void alElegir(e)}
          aria-describedby={fallo ? `${id}-error` : undefined}
        />
        {procesando ? <Giro /> : <Icono nombre="camara" className="size-6" />}
        <span>
          {procesando
            ? t('Preparando foto…')
            : caben <= 0
              ? t('Ya hay {n} fotos', { n: MAXIMO_FOTOS })
              : guardadas + fotos.length > 0
                ? t('Agregar otra foto')
                : t('Agregar fotos')}
        </span>
      </label>
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={fallo ? [t(fallo, { n: MAXIMO_FOTOS })] : []} />
    </div>
  )
}

function Miniatura({ blob, alt }: { blob: Blob; alt: string }) {
  const poner = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img || typeof URL.createObjectURL !== 'function') return
      const url = URL.createObjectURL(blob)
      img.src = url
      return () => URL.revokeObjectURL(url)
    },
    [blob],
  )
  return <img ref={poner} alt={alt} className="h-28 w-28 bg-pulpa object-cover" />
}
