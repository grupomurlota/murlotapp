import { db, type FotoLocal } from './db'

/**
 * Fotos de evidencia (RF-CEN-06, docs/TECNICO-PILOTO.md §5).
 *
 * - `comprimirFoto`: en el celular, JPEG con el lado mayor de 1600 px y calidad que apunta a
 *   ~200 KB. Al redibujar en canvas se pierden los metadatos EXIF (incluida la ubicación GPS): la
 *   fecha, la hora y quién la tomó se guardan aparte. Si el navegador no puede comprimir, se queda
 *   la foto original, pero solo si el bucket la acepta (`fotoAceptable`); si no, la pantalla pide
 *   tomarla otra vez.
 * - `guardarFoto`: la guarda en Dexie (tabla `fotos`) hasta que sube con su captura.
 */

/** Lo que acepta el bucket `evidencias` (migración 0006): tipos y tamaño máximo. */
export const TIPOS_FOTO_ACEPTADOS: readonly string[] = ['image/jpeg', 'image/png', 'image/webp']
export const TAMANO_MAXIMO_FOTO = 5 * 1024 * 1024

/**
 * ¿Storage aceptará esta foto? Una foto que el navegador no pudo comprimir (HEIC, o muy pesada) se
 * rechazaría al subir y la captura quedaría con error, quizá días después y sin poder repetirla.
 */
export function fotoAceptable(blob: Blob): boolean {
  return blob.size > 0 && blob.size <= TAMANO_MAXIMO_FOTO && TIPOS_FOTO_ACEPTADOS.includes(blob.type)
}

export interface OpcionesCompresion {
  /** Lado mayor en píxeles (1600). */
  ladoMayor?: number
  /** Calidad JPEG inicial (0.8). */
  calidad?: number
  /** Tamaño al que se apunta en bytes (~200 KB). */
  objetivoBytes?: number
  /** Calidad mínima a la que se baja buscando el objetivo (0.45). */
  calidadMinima?: number
  /**
   * Entrega siempre la foto redibujada, sin los metadatos de la original (por ejemplo, la ubicación), y falla si
   * no se pudo. Para toda foto que vaya a ver un cliente.
   */
  exigirRedibujo?: boolean
}

export interface MetaFoto {
  centroId: string
  /** Fecha y hora en que se tomó (ISO). */
  tomadaEn: string
  /** `personas.id` de quien la tomó (nulo si la sesión no lo tiene a la mano). */
  tomadaPor: string | null
  /** Campo de la plantilla (por ejemplo, `foto_frasco`). */
  campoId: string
}

interface ImagenDecodificada {
  ancho: number
  alto: number
  fuente: CanvasImageSource
  cerrar: () => void
}

interface Lienzo {
  contexto: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  aJpeg: (calidad: number) => Promise<Blob | null>
}

const TIEMPO_LIMITE_DECODIFICAR_MS = 15_000

async function decodificar(archivo: Blob): Promise<ImagenDecodificada | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      // 'from-image' respeta la orientación EXIF (fotos de celular giradas).
      const mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
      return { ancho: mapa.width, alto: mapa.height, fuente: mapa, cerrar: () => mapa.close() }
    } catch {
      // Algunos Safari no aceptan opciones o el formato: se intenta con <img>.
    }
  }
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null
  const url = URL.createObjectURL(archivo)
  try {
    const img = new Image()
    await new Promise<void>((resolver, rechazar) => {
      const temporizador = setTimeout(() => rechazar(new Error('La imagen tardó demasiado en abrir.')), TIEMPO_LIMITE_DECODIFICAR_MS)
      img.onload = () => {
        clearTimeout(temporizador)
        resolver()
      }
      img.onerror = () => {
        clearTimeout(temporizador)
        rechazar(new Error('No se pudo abrir la imagen.'))
      }
      img.src = url
    })
    return { ancho: img.naturalWidth, alto: img.naturalHeight, fuente: img, cerrar: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    return null
  }
}

function crearLienzo(ancho: number, alto: number): Lienzo | null {
  if (typeof OffscreenCanvas === 'function') {
    const lienzo = new OffscreenCanvas(ancho, alto)
    const contexto = lienzo.getContext('2d')
    if (contexto) {
      return {
        contexto,
        aJpeg: (calidad) => lienzo.convertToBlob({ type: 'image/jpeg', quality: calidad }).catch(() => null),
      }
    }
  }
  if (typeof document === 'undefined') return null
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  let contexto: CanvasRenderingContext2D | null = null
  try {
    contexto = lienzo.getContext('2d')
  } catch {
    contexto = null
  }
  if (!contexto) return null
  return {
    contexto,
    aJpeg: (calidad) =>
      new Promise((resolver) => {
        try {
          lienzo.toBlob((blob) => resolver(blob), 'image/jpeg', calidad)
        } catch {
          resolver(null)
        }
      }),
  }
}

/**
 * Comprime una foto en el celular: JPEG, lado mayor 1600 px, calidad que apunta a ~200 KB.
 * Si el navegador no puede (sin canvas, formato raro), devuelve el archivo original; solo falla con `exigirRedibujo`.
 */
export async function comprimirFoto(archivo: Blob, opciones: OpcionesCompresion = {}): Promise<Blob> {
  const ladoMayor = opciones.ladoMayor ?? 1600
  const objetivo = opciones.objetivoBytes ?? 200 * 1024
  const calidadMinima = opciones.calidadMinima ?? 0.45
  const sinRedibujar = (): Blob => {
    if (opciones.exigirRedibujo) throw new Error('No se pudo redibujar la foto.')
    return archivo
  }
  let imagen: ImagenDecodificada | null = null
  try {
    imagen = await decodificar(archivo)
    if (!imagen || imagen.ancho <= 0 || imagen.alto <= 0) return sinRedibujar()
    const escala = Math.min(1, ladoMayor / Math.max(imagen.ancho, imagen.alto))
    const ancho = Math.max(1, Math.round(imagen.ancho * escala))
    const alto = Math.max(1, Math.round(imagen.alto * escala))
    const lienzo = crearLienzo(ancho, alto)
    if (!lienzo) return sinRedibujar()
    // Fondo blanco: un PNG con transparencia no queda negro en JPEG.
    lienzo.contexto.fillStyle = '#FFFFFF'
    lienzo.contexto.fillRect(0, 0, ancho, alto)
    lienzo.contexto.drawImage(imagen.fuente, 0, 0, ancho, alto)

    let calidad = opciones.calidad ?? 0.8
    let mejor = await lienzo.aJpeg(calidad)
    // Se baja la calidad por pasos de 0.15 mientras pase claramente del objetivo, sin bajar de la mínima.
    while (mejor && mejor.size > objetivo * 1.25 && calidad - 0.15 >= calidadMinima - 1e-9) {
      calidad = Math.round((calidad - 0.15) * 100) / 100
      const otro = await lienzo.aJpeg(calidad)
      if (!otro) break
      mejor = otro
    }
    if (!mejor || mejor.size === 0) return sinRedibujar()
    // Un JPEG que ya era chico y no hubo que reducir: se queda el más ligero.
    if (!opciones.exigirRedibujo && escala === 1 && archivo.type === 'image/jpeg' && archivo.size <= mejor.size) return archivo
    return mejor.type ? mejor : new Blob([mejor], { type: 'image/jpeg' })
  } catch {
    return sinRedibujar()
  } finally {
    imagen?.cerrar()
  }
}

/** Guarda una foto en el celular hasta que suba con su captura. Devuelve su id local (UUID). */
export async function guardarFoto(blob: Blob, meta: MetaFoto): Promise<string> {
  const id = globalThis.crypto.randomUUID()
  const foto: FotoLocal = {
    id,
    colaId: null,
    centroId: meta.centroId,
    blob,
    tipoMime: blob.type || 'image/jpeg',
    tamanoBytes: blob.size,
    tomadaEn: meta.tomadaEn,
    autorId: meta.tomadaPor,
    campoId: meta.campoId,
    ruta: null,
    estado: 'pendiente',
  }
  await db.fotos.add(foto)
  return id
}

/** La foto guardada en el celular (con su blob si aún no sube). */
export async function leerFoto(fotoId: string): Promise<FotoLocal | undefined> {
  return db.fotos.get(fotoId)
}

const urls = new Map<string, string>()

/**
 * URL local para mostrar la miniatura (`URL.createObjectURL`). Nulo si la foto ya subió y se
 * liberó del celular, o si el navegador no puede crear la URL. Se reutiliza por foto; libérala con
 * `liberarUrlFoto` al quitarla de la pantalla si ya no se va a mostrar.
 */
export async function urlLocalFoto(fotoId: string): Promise<string | null> {
  const guardada = urls.get(fotoId)
  if (guardada) return guardada
  const foto = await db.fotos.get(fotoId)
  if (!foto?.blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null
  const url = URL.createObjectURL(foto.blob)
  urls.set(fotoId, url)
  return url
}

export function liberarUrlFoto(fotoId: string): void {
  const url = urls.get(fotoId)
  if (!url) return
  urls.delete(fotoId)
  if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url)
}
