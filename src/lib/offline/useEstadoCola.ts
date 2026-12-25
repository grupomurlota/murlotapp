import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { conteoEmpezado } from './conteos'
import { db as baseLocal, esDe, esDeCola, type BaseMurlotApp } from './db'
import { iniciarSincronizacion } from './sincronizar'
import { useEnLinea } from './useEnLinea'

export interface EstadoCola {
  /** Capturas que faltan por enviar (pendientes, enviando y con error; los borradores no cuentan). */
  porEnviar: number
  /** De esas, las que el servidor rechazó y esperan a la persona. */
  conError: number
  /** true mientras alguna captura se está enviando. */
  enviando: boolean
  /** Marca ISO del último intento de envío (con o sin éxito). */
  ultimoIntento?: string
  /** Capturas por enviar de otra persona que usó este celular: esperan a que vuelva a entrar. */
  deOtraPersona: number
  /** Lo que la persona dejó sin terminar: capturas y conteos de la bodega (uno cada conteo). No se envían. */
  borradores: number
  /** false hasta la primera lectura del celular: los conteos en cero todavía no significan «nada». */
  contado: boolean
  /** true si falló la lectura del celular: los conteos pueden no estar al día y `contado` queda en false. */
  errorLectura?: boolean
  /** ¿Hay señal? */
  enLinea: boolean
}

export type ConteoCola = Omit<EstadoCola, 'enLinea' | 'contado' | 'errorLectura'>

const VACIO: ConteoCola = { porEnviar: 0, conError: 0, enviando: false, deOtraPersona: 0, borradores: 0 }

/**
 * Lee el conteo de la cola desde Dexie (sin React). Con `personaId`, cuenta solo lo de esa persona
 * y aparte lo de otras personas que usaron el celular (sin `personaId`, todo es de la persona).
 */
export async function leerEstadoCola(base: BaseMurlotApp = baseLocal, personaId?: string | null): Promise<ConteoCola> {
  let pendientes = 0
  let enviando = 0
  let conError = 0
  let deOtraPersona = 0
  let borradores = 0
  let ultimoIntento: string | undefined
  await base.capturas.each((c) => {
    if (c.estado === 'borrador' && esDe(c, personaId ?? undefined)) borradores += 1
    if (c.estado !== 'pendiente' && c.estado !== 'enviando' && c.estado !== 'error') return
    if (!esDe(c, personaId ?? undefined)) {
      deOtraPersona += 1
      return
    }
    if (c.estado === 'pendiente') pendientes += 1
    else if (c.estado === 'enviando') enviando += 1
    else conError += 1
    if (c.ultimoIntento && (!ultimoIntento || c.ultimoIntento > ultimoIntento)) ultimoIntento = c.ultimoIntento
  })
  // Caja chica y otros envíos de la cola genérica cuentan igual (sin mostrar montos).
  await base.cola.each((e) => {
    if (e.estado !== 'pendiente' && e.estado !== 'enviando' && e.estado !== 'error') return
    if (!esDeCola(e, personaId ?? undefined)) {
      deOtraPersona += 1
      return
    }
    if (e.estado === 'pendiente') pendientes += 1
    else if (e.estado === 'enviando') enviando += 1
    else conError += 1
  })
  await base.conteos.each((c) => {
    if (esDe(c, personaId ?? undefined) && conteoEmpezado(c)) borradores += 1
  })
  return { porEnviar: pendientes + enviando + conError, conError, enviando: enviando > 0, ultimoIntento, deOtraPersona, borradores }
}

/**
 * Estado de la cola de envío, en vivo (Dexie liveQuery): para la barra de conexión, el contador de
 * «por enviar» y la pantalla de pendientes (RF-CEN-04). `personaId` es quien tiene la sesión: lo de
 * otras personas que usaron el celular se cuenta aparte.
 *
 * También arranca el envío automático (`iniciarSincronizacion`, idempotente) para que la cola se
 * mueva sola en cualquier pantalla que muestre el conteo.
 */
export function useEstadoCola(personaId?: string | null): EstadoCola {
  const enLinea = useEnLinea()
  // Se guarda de quién es el conteo: al cambiar de persona, el anterior deja de valer.
  const [leido, setLeido] = useState<{ personaId: typeof personaId; conteo: ConteoCola; error: boolean } | null>(null)

  useEffect(() => {
    iniciarSincronizacion()
  }, [])

  useEffect(() => {
    const suscripcion = liveQuery(() => leerEstadoCola(baseLocal, personaId)).subscribe({
      next: (conteo) => setLeido({ personaId, conteo, error: false }),
      // Si ya había un conteo de la persona, se conserva para quien solo muestra cuánto falta.
      error: () =>
        setLeido((antes) => ({ personaId, conteo: antes && antes.personaId === personaId ? antes.conteo : VACIO, error: true })),
    })
    return () => suscripcion.unsubscribe()
  }, [personaId])

  const suyo = leido !== null && leido.personaId === personaId ? leido : null
  const errorLectura = suyo?.error ?? false
  return { ...(suyo?.conteo ?? VACIO), contado: suyo !== null && !errorLectura, errorLectura, enLinea }
}
