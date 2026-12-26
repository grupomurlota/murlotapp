import { db, esDeCola, TIPO_VISITA, TIPO_VISITA_SALIDA, type EnvioCola, type PayloadRegistro } from './db'

/**
 * Los nombres de las visitas (RF-CEN-19) no se quedan en el celular más de lo necesario. Va aparte de `visitasCentro.ts`
 * porque lo usa la sesión.
 */

let salidas = 0
/** Cuántas veces se ha salido: una descarga que empezó antes ya no se guarda. */
export const vecesQueSalio = (): number => salidas

const centroDe = (e: EnvioCola) => String((e.payload as PayloadRegistro).fila.centro_id)

/**
 * Borra las visitas que esta persona tiene en el celular, menos las de los centros de los que sigue siendo responsable:
 * la copia descargada y lo ya enviado. Lo que falta por enviar no se toca.
 */
export async function borrarVisitas(personaId: string, menosDe: readonly string[]): Promise<void> {
  await db.transaction('rw', [db.visitasCentro, db.cola], async () => {
    await db.visitasCentro.filter((c) => c.personaId === personaId && !menosDe.includes(c.centroId)).delete()
    await db.cola
      .where('estado')
      .equals('enviado')
      .filter((e) => (e.tipo === TIPO_VISITA || e.tipo === TIPO_VISITA_SALIDA) && esDeCola(e, personaId) && !menosDe.includes(centroDe(e)))
      .delete()
  })
}

/** Al salir se borran las de todos los centros. */
export function borrarVisitasAlSalir(personaId: string): Promise<void> {
  salidas += 1
  return borrarVisitas(personaId, [])
}
