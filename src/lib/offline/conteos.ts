import { db, type ConteoBorrador } from './db'

/** El conteo de la bodega a medias, uno por centro y persona. Se envía con `encolarConteo` (cola.ts). */

/** Cuántos productos llevan algo escrito. */
export function conteoContados(c: Pick<ConteoBorrador, 'filas'>): number {
  return c.filas.filter((f) => f.cantidad.trim() !== '').length
}

/** ¿Ya tiene algo escrito? Uno recién abierto no cuenta como «a medias». */
export function conteoEmpezado(c: Pick<ConteoBorrador, 'filas'>): boolean {
  return conteoContados(c) > 0
}

export async function leerConteo(centroId: string, autorId: string | null | undefined): Promise<ConteoBorrador | undefined> {
  return db.conteos.get([centroId, autorId ?? ''])
}

/** Guarda el conteo. Si ya se envió no lo revive: un guardado que llega tarde no deja otro a medias. */
export async function guardarConteo(c: ConteoBorrador): Promise<void> {
  await db.transaction('rw', [db.conteos, db.capturas], async () => {
    const enviadas = await db.capturas.bulkGet(c.filas.map((f) => f.capturaId))
    if (enviadas.some(Boolean)) return
    await db.conteos.put(c)
  })
}

export async function descartarConteo(centroId: string, autorId: string | null | undefined): Promise<void> {
  await db.conteos.delete([centroId, autorId ?? ''])
}

/** Los conteos a medias del celular, de todos los centros y personas, del más nuevo al más antiguo. */
export async function listarConteos(): Promise<ConteoBorrador[]> {
  const todos = await db.conteos.toArray()
  return todos.filter(conteoEmpezado).sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
}
