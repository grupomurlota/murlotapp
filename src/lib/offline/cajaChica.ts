import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db, esDeCola, TIPO_CAJA_CHICA, type EnvioCola, type PayloadCajaLocal } from './db'
import { intentarEnviar } from './sincronizar'

/**
 * Caja chica sin señal (RF-CEN-14, CLAUDE.md reglas 1 y 6).
 *
 * El movimiento se guarda en la cola genérica del celular (`cola`, tipo `caja_chica`) con la foto
 * del comprobante en `fotos`, y el motor de sincronización lo manda a `finanzas.movimientos_caja`
 * cuando hay señal (idempotente por id). Nunca pasa por la tabla general de capturas.
 */

export interface MovimientoCajaNuevo {
  id: string
  centroId: string
  fecha: string
  concepto: string
  categoria: string
  tipo: 'ingreso' | 'gasto'
  monto: number
  fotoId: string
  autorId: string | null
}

/** Guarda el movimiento en el celular y pide un intento de envío. Guardar dos veces no duplica. */
export async function encolarMovimientoCaja(m: MovimientoCajaNuevo): Promise<void> {
  if (!m.id || !m.centroId || !m.fecha || !m.concepto.trim() || !m.categoria || !(m.monto > 0) || !m.fotoId) {
    throw new Error('Al movimiento le falta la fecha, el concepto, la categoría, el monto o el comprobante.')
  }
  const payload: PayloadCajaLocal = {
    movimiento: {
      id: m.id,
      centro_id: m.centroId,
      fecha: m.fecha,
      concepto: m.concepto.trim(),
      categoria: m.categoria,
      tipo: m.tipo,
      monto: Math.round(m.monto * 100) / 100,
    },
    fotoId: m.fotoId,
    autorId: m.autorId,
  }
  await db.transaction('rw', [db.cola, db.fotos], async () => {
    const actual = await db.cola.get(m.id)
    if (actual && actual.estado !== 'error') return
    await db.cola.put({
      id: m.id,
      tipo: TIPO_CAJA_CHICA,
      payload,
      intentos: actual?.intentos ?? 0,
      estado: 'pendiente',
      ultimoError: null,
      siguienteIntento: null,
      creadoEn: actual?.creadoEn ?? new Date().toISOString(),
    })
    await db.fotos.update(m.fotoId, { colaId: m.id })
  })
  void intentarEnviar().catch(() => undefined)
}

/** Movimientos de caja de esta persona guardados en el celular (por enviar, con error o enviados). */
export async function listarCajaLocal(centroId: string, personaId: string | null | undefined): Promise<EnvioCola[]> {
  const todos = await db.cola.where('estado').anyOf('pendiente', 'enviando', 'error', 'enviado').toArray()
  return todos
    .filter((e) => e.tipo === TIPO_CAJA_CHICA && (e.payload as PayloadCajaLocal).movimiento.centro_id === centroId && esDeCola(e, personaId))
    .sort((a, b) => b.creadoEn.localeCompare(a.creadoEn))
}

/** Lo que falta por enviar de esta persona, en cualquier centro (la pantalla activa no lo limita). */
export async function listarCajaSinEnviar(personaId: string | undefined): Promise<EnvioCola[]> {
  const todos = await db.cola.where('estado').anyOf('pendiente', 'enviando', 'error').toArray()
  return todos.filter((e) => e.tipo === TIPO_CAJA_CHICA && esDeCola(e, personaId)).sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
}

/** `listarCajaLocal`, en vivo. */
export function useCajaLocal(centroId: string | null, personaId: string | null | undefined): EnvioCola[] {
  const [lista, setLista] = useState<EnvioCola[]>([])
  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(() => listarCajaLocal(centroId, personaId)).subscribe({ next: setLista, error: () => undefined })
    return () => s.unsubscribe()
  }, [centroId, personaId])
  return lista
}
