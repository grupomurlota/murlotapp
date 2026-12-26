import { useEffect, useState } from 'react'
import { BUCKET_EVIDENCIAS } from '../lib/offline/transporte'
import { useEnLinea } from '../lib/offline/useEnLinea'
import { useSesion } from '../lib/supabase/sesionContexto'

/** Las fotos se bajan en tamaño completo: con señal débil, muchas a la vez no terminan nunca. */
const DESCARGAS_A_LA_VEZ = 3
let enCurso = 0
const enFila: (() => void)[] = []

async function porTurno<T>(descargar: () => Promise<T>): Promise<T> {
  if (enCurso >= DESCARGAS_A_LA_VEZ) await new Promise<void>((seguir) => enFila.push(seguir))
  else enCurso += 1
  try {
    return await descargar()
  } finally {
    // El lugar pasa directo a la siguiente de la fila.
    const siguiente = enFila.shift()
    if (siguiente) siguiente()
    else enCurso -= 1
  }
}

/** `espera`: nadie la ha pedido. `no_disponible`: no existe o la persona no la puede ver. */
export type EstadoFoto = 'espera' | 'cargando' | 'lista' | 'sin_senal' | 'no_disponible'

export interface FotoRemota {
  /** Dirección local (`blob:`) mientras está `lista`; se libera al salir de la pantalla. */
  url: string | null
  estado: EstadoFoto
  reintentar: () => void
}

/**
 * Una foto de evidencia guardada en el servidor. Baja el archivo con los permisos de la sesión: nunca se arma un enlace
 * que otra persona pueda abrir. Con `activo` falso no descarga nada.
 */
export function useFotoEvidencia(ruta: string, activo: boolean, bucket = BUCKET_EVIDENCIAS): FotoRemota {
  const { cliente } = useSesion()
  const enLinea = useEnLinea()
  const [intento, setIntento] = useState(0)
  const [resultado, setResultado] = useState<{ de: string; url: string | null; estado: EstadoFoto } | null>(null)
  const de = `${ruta}|${intento}`
  const actual = resultado?.de === de ? resultado : null
  // Una que ya se bajó sigue a la vista aunque se vaya la señal.
  const puede = activo && cliente !== null && (enLinea || actual?.estado === 'lista')

  useEffect(() => {
    if (!puede || !cliente) return
    let vigente = true
    let url: string | null = null
    porTurno(async () => (vigente ? cliente.storage.from(bucket).download(ruta) : null)).then(
      (respuesta) => {
        if (!vigente || !respuesta) return
        if (respuesta.data) {
          url = URL.createObjectURL(respuesta.data)
          setResultado({ de, url, estado: 'lista' })
        } else {
          // Sin red, storage-js responde un error sin `status`.
          const status = (respuesta.error as { status?: number } | null)?.status
          setResultado({ de, url: null, estado: status ? 'no_disponible' : 'sin_senal' })
        }
      },
      () => {
        if (vigente) setResultado({ de, url: null, estado: 'sin_senal' })
      },
    )
    return () => {
      vigente = false
      if (!url) return
      URL.revokeObjectURL(url)
      setResultado(null)
    }
  }, [ruta, bucket, puede, cliente, de])

  const estado: EstadoFoto = !activo ? 'espera' : (actual?.estado ?? (puede ? 'cargando' : 'sin_senal'))
  return { url: activo ? (actual?.url ?? null) : null, estado, reintentar: () => setIntento((n) => n + 1) }
}
