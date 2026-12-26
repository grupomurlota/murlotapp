import { useEffect, useEffectEvent, useState } from 'react'
import { t } from '../lib/idioma/idioma'
import { Boton } from './Boton'
import { Giro } from './Giro'
import { Icono } from './Icono'
import { useFotoEvidencia } from './useFotoEvidencia'

interface Props {
  /** Ruta en el bucket. */
  ruta: string
  /** Por omisión, `evidencias`. */
  bucket?: string
  alt: string
  /** Mientras sea falso no se descarga ni se dibuja nada. */
  cargar: boolean
  /** Ya se ve, o ya se supo que no se va a ver. */
  alTerminar?: () => void
}

/** Foto de evidencia guardada en el servidor, con lo que pasa mientras llega o si no llega. */
export function FotoEvidencia({ ruta, bucket, alt, cargar, alTerminar }: Props) {
  const { url, estado, reintentar } = useFotoEvidencia(ruta, cargar, bucket)
  // El archivo llegó, pero el navegador no lo pudo dibujar.
  const [danada, setDanada] = useState<string | null>(null)
  const fallo = estado === 'sin_senal' || estado === 'no_disponible' || (url !== null && danada === url)
  const avisar = useEffectEvent(() => alTerminar?.())
  useEffect(() => {
    if (fallo) avisar()
  }, [fallo])

  if (estado === 'espera') return null
  if (fallo) {
    return (
      <div className="flex flex-col items-start text-base">
        <p className="flex items-start gap-2 text-tinta-2">
          <Icono nombre={estado === 'sin_senal' ? 'sinSenal' : 'camara'} className="mt-0.5 size-5 shrink-0" />
          {estado === 'sin_senal' ? t('La foto se ve con señal.') : t('No se pudo abrir la foto.')}
        </p>
        <Boton variante="enlace" onClick={reintentar} className="print:hidden">
          {t('Volver a intentar')} <span className="sr-only">{alt}</span>
        </Boton>
      </div>
    )
  }
  if (!url) {
    return (
      <div role="status" className="flex min-h-48 items-center justify-center gap-2 bg-pulpa p-3 text-base text-tinta">
        <Giro />
        {t('Descargando foto…')}
      </div>
    )
  }
  return <img src={url} alt={alt} onLoad={() => alTerminar?.()} onError={() => setDanada(url)} className="max-h-96 min-h-48 w-full bg-pulpa object-contain" />
}
