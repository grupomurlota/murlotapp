import type { SupabaseClient } from '@supabase/supabase-js'
import { BUCKET_PORTAL } from '../../lib/dominio/casos'
import { m, t } from '../../lib/idioma/idioma'
import { yaExiste } from '../../lib/offline/transporte'
import { esErrorDeRed } from '../admin/errores'

/** Foto ya redibujada, lista para subir. Su `id` es el nombre del archivo: volver a subirla no la repite. */
export interface FotoNueva {
  id: string
  blob: Blob
}

/** Las fotos no se pudieron subir, y no por falta de señal. */
class ErrorFotos extends Error {}

/** Sube las fotos a la carpeta del caso y regresa sus rutas. Va antes de guardar el mensaje que las lleva. */
export async function subirFotos(cliente: SupabaseClient, organizacionId: string, casoId: string, fotos: FotoNueva[]): Promise<string[]> {
  const rutas: string[] = []
  for (const { id, blob } of fotos) {
    const ruta = `${organizacionId}/${casoId}/${id}.jpg`
    const { error } = await cliente.storage.from(BUCKET_PORTAL).upload(ruta, blob, { upsert: false, contentType: 'image/jpeg' })
    if (error && !yaExiste(error)) throw esErrorDeRed(error) ? error : new ErrorFotos(error.message)
    rutas.push(ruta)
  }
  return rutas
}

/** Lo que la base le explica al cliente sobre un caso (22023). Aquí solo para traducirlo. */
const DE_LA_BASE: readonly string[] = [
  m('Este caso ya está cerrado.'),
  m('Solo puede cerrar un caso que ya está resuelto.'),
  m('Elija una calificación del 1 al 5.'),
]

/** Qué pasó al enviar, en palabras. En todos los casos lo escrito sigue en la pantalla. */
export function mensajeErrorCaso(error: unknown, usted: boolean): string {
  const e = error as { code?: string; message?: string } | null
  if (error instanceof ErrorFotos) {
    return usted
      ? t('No pudimos subir sus fotos. Inténtelo otra vez o quítelas para enviar sin ellas.')
      : 'No pudimos subir las fotos. Inténtalo otra vez o quítalas para enviar sin ellas.'
  }
  if (esErrorDeRed(error)) {
    return usted
      ? t('No hay señal. Lo que escribió sigue aquí mientras no salga de esta pantalla: envíelo cuando vuelva.')
      : 'No hay señal. Lo que escribiste sigue aquí: envíalo cuando vuelva.'
  }
  // 22023: la base explica qué pasó, en español. Lo que no está en la lista se dice como llegó.
  if (e?.code === '22023' && e.message) return DE_LA_BASE.includes(e.message) ? t(e.message) : e.message
  if (e?.code === '42501') return usted ? t('Su cuenta no puede hacer este cambio.') : 'No tienes permiso para este cambio.'
  return usted ? t('No pudimos enviarlo. Inténtelo otra vez en un momento.') : 'No pudimos guardarlo. Inténtalo otra vez en un momento.'
}
