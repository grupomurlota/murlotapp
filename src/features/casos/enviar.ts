import type { SupabaseClient } from '@supabase/supabase-js'
import { BUCKET_PORTAL } from '../../lib/dominio/casos'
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

/** Qué pasó al enviar, en palabras. En todos los casos lo escrito sigue en la pantalla. */
export function mensajeErrorCaso(error: unknown, usted: boolean): string {
  const e = error as { code?: string; message?: string } | null
  if (error instanceof ErrorFotos) {
    return usted
      ? 'No pudimos subir sus fotos. Inténtelo otra vez o quítelas para enviar sin ellas.'
      : 'No pudimos subir las fotos. Inténtalo otra vez o quítalas para enviar sin ellas.'
  }
  if (esErrorDeRed(error)) {
    return usted
      ? 'No hay señal. Lo que escribió sigue aquí mientras no salga de esta pantalla: envíelo cuando vuelva.'
      : 'No hay señal. Lo que escribiste sigue aquí: envíalo cuando vuelva.'
  }
  // 22023: la base explica qué pasó, en español.
  if (e?.code === '22023' && e.message) return e.message
  if (e?.code === '42501') return usted ? 'Su cuenta no puede hacer este cambio.' : 'No tienes permiso para este cambio.'
  return usted ? 'No pudimos enviarlo. Inténtelo otra vez en un momento.' : 'No pudimos guardarlo. Inténtalo otra vez en un momento.'
}
