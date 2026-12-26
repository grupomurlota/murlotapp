import { PREFIJO_BORRADOR_CASO } from '../casos/borradores'
import { db } from '../../lib/offline/db'
import { PREFIJO_RECORRIDO } from '../../lib/recorrido/memoria'
import {
  CLAVE_CENTRO_ANTERIOR,
  PREFIJO_BIBLIOTECA,
  PREFIJO_CENTRO_ACTIVO,
  PREFIJO_PERFIL,
  PREFIJO_PORTAL,
  PREFIJO_PORTAL_VISTOS,
} from '../../lib/supabase/sesion'

/**
 * Lo que la app guarda en el celular aparte de la base de demostración: la base Dexie «murlotapp»
 * (catálogo y tareas en caché, cola de envíos sin señal, fotos) y el perfil, el centro activo, lo del
 * portal, los borradores de respuesta y los recorridos vistos en localStorage, y los documentos guardados de la
 * biblioteca. «Reiniciar datos de demostración» lo borra para que no reaparezca lo de antes (por ejemplo, que la
 * cola reenvíe capturas a la base recién creada).
 *
 * Si Dexie no termina de borrar a tiempo (otra pestaña no la suelta), rechaza: el reinicio se detiene
 * antes de tocar la base de demostración y la pantalla lo dice.
 */
export async function borrarDatosLocalesDeLaApp(esperaMs = 10_000): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      // disableAutoOpen: false para que la misma instancia se pueda volver a usar si no se recarga.
      db.delete({ disableAutoOpen: false }),
      new Promise<never>((_, rechazar) => {
        reloj = setTimeout(() => rechazar(new Error('No se pudo borrar la base local de la app a tiempo.')), esperaMs)
      }),
    ])
  } finally {
    if (reloj !== undefined) clearTimeout(reloj)
  }

  try {
    const nombres = (await globalThis.caches?.keys()) ?? []
    await Promise.all(nombres.filter((n) => n.startsWith(PREFIJO_BIBLIOTECA)).map((n) => caches.delete(n)))
  } catch {
    // Sin acceso a la caché del navegador: no hay documentos que borrar.
  }

  try {
    const almacen = globalThis.localStorage
    if (!almacen) return
    const prefijos = [PREFIJO_CENTRO_ACTIVO, PREFIJO_PERFIL, PREFIJO_PORTAL, PREFIJO_PORTAL_VISTOS, PREFIJO_BORRADOR_CASO, PREFIJO_RECORRIDO]
    const claves: string[] = []
    for (let i = 0; i < almacen.length; i++) {
      const clave = almacen.key(i)
      if (clave && (clave === CLAVE_CENTRO_ANTERIOR || prefijos.some((p) => clave.startsWith(p)))) claves.push(clave)
    }
    for (const clave of claves) almacen.removeItem(clave)
  } catch {
    // Almacenamiento bloqueado: no hay nada que borrar.
  }
}
