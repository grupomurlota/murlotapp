import { db, esDeCola, TIPO_ENTREGA, TIPO_VISITA, TIPO_VISITA_SALIDA, type EnvioCola, type PayloadRegistro } from './db'

/**
 * Los nombres de las visitas (RF-CEN-19) y las entregas a clientes (RF-POR-10) no se quedan en el celular más de lo
 * necesario. Va aparte de `visitasCentro.ts` y `entregasCentro.ts` porque lo usa la sesión.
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

/** Borra la lista de entregas que esta persona descargó y las que ya envió, con sus fotos. Lo que falta por enviar no se toca. */
async function borrarEntregas(personaId: string): Promise<void> {
  await db.transaction('rw', [db.entregas, db.cola, db.fotos], async () => {
    await db.entregas.filter((c) => c.personaId === personaId).delete()
    const enviadas = await db.cola.where('estado').equals('enviado').filter((e) => e.tipo === TIPO_ENTREGA && esDeCola(e, personaId)).primaryKeys()
    await db.fotos.where('colaId').anyOf(enviadas).delete()
    await db.cola.bulkDelete(enviadas)
  })
}

/** Al salir se borran las visitas y las entregas de todos los centros. */
export async function borrarAlSalir(personaId: string): Promise<void> {
  salidas += 1
  await Promise.all([borrarVisitas(personaId, []), borrarEntregas(personaId)])
}
