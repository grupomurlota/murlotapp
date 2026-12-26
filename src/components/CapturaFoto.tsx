import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { comprimirFoto, fotoAceptable, guardarFoto, urlLocalFoto } from '../lib/offline/fotos'
import { useSinGuardar } from '../lib/useSinGuardar'
import { Giro } from './Giro'
import { Icono } from './Icono'
import { MensajeCampo } from './MensajeCampo'
import { describirCon } from './describirCon'
import { clasesBoton } from './estilosBoton'

export interface DatosFoto {
  centroId: string
  /** `personas.id` de quien toma la foto. */
  tomadaPor: string | null
  /** Campo de la plantilla (`foto_frasco`). */
  campoId: string
}

interface Props {
  /** id del botón para tomar la foto (el foco va aquí si hay un error). */
  id: string
  etiqueta: string
  /** Guía de encuadre en palabras («Que se vea el frasco con su lote»). */
  guia: string
  ayuda?: string
  obligatorio?: boolean
  /** id de la foto guardada en el celular, o nulo. */
  fotoId: string | null
  onCambio: (fotoId: string | null) => void
  datos: DatosFoto
  errores?: string[]
  /** Mientras la foto se comprime y se guarda: quien la pide como opcional no debe guardar sin ella. */
  onProcesando?: (procesando: boolean) => void
}

/**
 * Captura de foto (RF-CEN-06, docs/05 «Foto obligatoria»): botón grande que abre la cámara del
 * celular (`capture="environment"`), guía de encuadre en texto, compresión en el celular
 * (`comprimirFoto`), guardado local con fecha, hora y autor (`guardarFoto`), miniatura y «Repetir foto».
 * Sin señal funciona igual: la foto sube sola con la captura.
 */
export function CapturaFoto({ id, etiqueta, guia, ayuda, obligatorio, fotoId, onCambio, datos, errores = [], onProcesando }: Props) {
  // La cámara está abierta: la foto que se tome llega a esta página, que no debe recargarse.
  const [tomando, setTomando] = useState(false)
  const [procesando, setProcesando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [url, setUrl] = useState<{ de: string; url: string | null } | null>(null)
  const entrada = useRef<HTMLInputElement>(null)
  useSinGuardar(tomando || procesando)

  // Cerrar la cámara sin tomar foto solo se sabe por el aviso `cancel` del navegador.
  useEffect(() => {
    const control = entrada.current
    const alCancelar = () => setTomando(false)
    control?.addEventListener('cancel', alCancelar)
    return () => control?.removeEventListener('cancel', alCancelar)
  }, [])

  useEffect(() => {
    if (!fotoId) return
    let activo = true
    Promise.resolve(urlLocalFoto(fotoId))
      .then((u) => {
        if (activo) setUrl({ de: fotoId, url: typeof u === 'string' ? u : null })
      })
      .catch(() => {
        if (activo) setUrl({ de: fotoId, url: null })
      })
    return () => {
      activo = false
    }
  }, [fotoId])

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0]
    // Se limpia para que «Repetir foto» con el mismo archivo vuelva a disparar el cambio.
    e.target.value = ''
    setTomando(false)
    if (!archivo) return
    setProcesando(true)
    onProcesando?.(true)
    setFallo(null)
    try {
      const comprimida = await comprimirFoto(archivo)
      if (!fotoAceptable(comprimida)) {
        // El navegador no pudo convertirla (por ejemplo, HEIC) o pesa demasiado: el servidor no la aceptaría.
        setFallo('No pudimos usar esta foto. Tómala otra vez con la cámara.')
        return
      }
      const nuevoId = await guardarFoto(comprimida, {
        centroId: datos.centroId,
        tomadaEn: new Date().toISOString(),
        tomadaPor: datos.tomadaPor,
        campoId: datos.campoId,
      })
      onCambio(nuevoId)
    } catch {
      setFallo('No pudimos guardar la foto. Inténtalo de nuevo.')
    } finally {
      setProcesando(false)
      onProcesando?.(false)
    }
  }

  const idGuia = `${id}-guia`
  const idAyuda = ayuda ? `${id}-ayuda` : null
  const idError = errores.length > 0 || fallo ? `${id}-error` : null
  const miniatura = fotoId && url?.de === fotoId ? url.url : null
  const hayFoto = Boolean(fotoId)

  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg font-bold leading-snug">
        {etiqueta}
        <span className="font-normal text-tinta-2">{obligatorio ? ' (obligatoria)' : ' (opcional)'}</span>
      </p>
      <p id={idGuia} className="flex items-start gap-2 text-lg leading-snug">
        <Icono nombre="ver" className="mt-0.5 size-6 shrink-0 text-tinta-2" />
        <span>{guia}</span>
      </p>
      {ayuda ? (
        <p id={idAyuda ?? undefined} className="text-lg leading-snug text-tinta-2">
          {ayuda}
        </p>
      ) : null}

      {hayFoto ? (
        <figure className="flex flex-col gap-2">
          {miniatura ? (
            <img src={miniatura} alt={`Foto tomada: ${etiqueta}`} className="max-h-64 w-full bg-pulpa object-contain" />
          ) : (
            <div className="flex h-32 items-center justify-center bg-pulpa text-lg text-tinta">
              <Icono nombre="camara" className="mr-2 size-6" />
              Foto guardada
            </div>
          )}
          <figcaption className="inline-flex items-center gap-2 bg-costal text-lg font-semibold text-exito">
            <Icono nombre="completo" className="size-6 shrink-0" />
            Foto guardada en tu celular
          </figcaption>
        </figure>
      ) : null}

      {/* Secundario aunque sea obligatoria: el botón amarillo de la pantalla es el de avanzar. */}
      <label
        className={`relative cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${clasesBoton({
          variante: 'secundario',
          tamano: 'captura',
          ancho: true,
          ocupado: procesando,
        })}`}
      >
        <input
          ref={entrada}
          id={id}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          disabled={procesando}
          onClick={() => setTomando(true)}
          onChange={alElegir}
          aria-describedby={describirCon(idGuia, idAyuda, idError)}
          aria-invalid={errores.length > 0 || undefined}
        />
        {procesando ? <Giro /> : <Icono nombre={hayFoto ? 'reintentar' : 'camara'} className="size-6" />}
        <span>{procesando ? 'Guardando foto…' : hayFoto ? 'Repetir foto' : 'Tomar foto'}</span>
        <span className="sr-only">{`: ${etiqueta}`}</span>
      </label>
      {procesando ? (
        <p role="status" className="sr-only">
          Guardando foto…
        </p>
      ) : null}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={fallo ? [fallo, ...errores] : errores} />
    </div>
  )
}
