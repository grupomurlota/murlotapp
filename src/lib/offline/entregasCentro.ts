import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { claveEntrega, type CambioEntrega, type Entrega } from '../dominio/pedidos'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { useSesion } from '../supabase/sesionContexto'
import { vecesQueSalio } from './borrarVisitas'
import { db, esDeCola, TIPO_ENTREGA, type EntregasGuardadas, type EnvioCola, type PayloadEntrega } from './db'
import { useDescargaTrasEnvio } from './operacion'
import { intentarEnviar } from './sincronizar'
import { useEnLinea } from './useEnLinea'

/**
 * Las entregas de los pedidos en el celular de Centros (RF-POR-10): se ven y se registran sin señal, y salen solas
 * cuando vuelve. De la lista solo se guardan las que faltan por hacer; las ya resueltas se ven con señal.
 * SUPUESTO: aunque traen datos de clientes, se guardan en el celular, por persona y centro; sin ellas, logística no
 * podría registrar en la calle. Al salir se borran (`borrarAlSalir`).
 *
 * Dos personas pueden registrar, mover o cancelar la misma: gana la primera que llega. A la segunda la base le contesta
 * que alguien más ya la registró, y lo suyo se queda aquí hasta que lo corrija o lo descarte.
 */

/** Una foto nueva, ya redibujada. Su `id` es el nombre del archivo: volver a subirla no la repite. */
export interface FotoDeEntrega {
  id: string
  blob: Blob
}

/** Una entrega de la lista, con lo que esta persona registró y no ha llegado al servidor. */
export type EntregaLocal = Entrega & { envio?: EnvioCola }

/** Cómo se pide la lista a la base (`cargarEntregas`). */
type Cargar = (cliente: SupabaseClient, centroId: string) => Promise<Entrega[]>

/** La base dice que esta persona no puede leerlas. */
const SIN_PERMISO = '42501'

const payloadDe = (e: EnvioCola) => e.payload as PayloadEntrega
const claveDe = (e: EnvioCola) => claveEntrega(payloadDe(e).p)
/** Con 22023 el formulario enseña el texto tal cual. */
const conTexto = (texto: string) => Object.assign(new Error(texto), { code: '22023' })

// --- Guardar -----------------------------------------------------------------------------------

/**
 * Guarda en el celular lo que se registró de una entrega, con sus fotos nuevas, y pide un intento. Si esta persona ya
 * tenía algo sin enviar de la misma entrega, lo reemplaza. `entrega` es como está en la base, sin lo que falta enviar.
 */
export async function encolarEntrega(entrega: Entrega, cambio: CambioEntrega, nuevas: readonly FotoDeEntrega[], autorId: string | null): Promise<void> {
  const id = globalThis.crypto.randomUUID()
  const ahora = new Date().toISOString()
  const fotoIds = nuevas.map((f) => f.id)
  const payload: PayloadEntrega = {
    autorId,
    p: { id: entrega.entrega_id ?? id, pedido_id: entrega.pedido_id, fecha: entrega.fecha, ...cambio, antes: entrega.estado, visto_en: entrega.actualizado_en ?? null },
    fotoIds,
    entrega,
  }
  try {
    await db.transaction('rw', [db.cola, db.fotos], async () => {
      const anteriores = await db.cola
        .filter((e) => e.tipo === TIPO_ENTREGA && e.estado !== 'enviado' && payloadDe(e).autorId === autorId && claveDe(e) === claveEntrega(entrega))
        .toArray()
      if (anteriores.some((e) => e.estado === 'enviando')) throw conTexto('Se está enviando. Espera un momento y vuelve a intentar.')
      for (const { id: fotoId, blob } of nuevas) {
        // Una que ya estaba solo cambia de envío: si ya había subido, no se repite.
        if (await db.fotos.update(fotoId, { colaId: id })) continue
        await db.fotos.add({
          id: fotoId, colaId: id, centroId: entrega.centro_id ?? '', blob, tipoMime: blob.type || 'image/jpeg', tamanoBytes: blob.size,
          tomadaEn: ahora, autorId, ruta: null, estado: 'pendiente',
        })
      }
      const viejos = anteriores.map((e) => e.id)
      await db.fotos.where('colaId').anyOf(viejos).delete()
      await db.cola.bulkDelete(viejos)
      await db.cola.add({ id, tipo: TIPO_ENTREGA, payload, intentos: 0, estado: 'pendiente', ultimoError: null, siguienteIntento: null, creadoEn: ahora })
    })
  } catch (error) {
    throw (error as { code?: string }).code === '22023' ? error : conTexto('No pudimos guardarla en tu celular. Inténtalo de nuevo.')
  }
  void intentarEnviar().catch(() => undefined)
}

// --- Descargar ---------------------------------------------------------------------------------

const enviosDelCentro = (centroId: string) =>
  db.cola.filter((e) => e.tipo === TIPO_ENTREGA && payloadDe(e).entrega.centro_id === centroId).toArray()

/**
 * Descarga las entregas del centro y guarda las que faltan por hacer. Regresa todas. Si falla, la copia anterior sigue;
 * solo se borra si la base dice que esta persona ya no puede leerlas.
 */
export async function sincronizarEntregas(centroId: string, personaId: string, cliente: SupabaseClient, cargar: Cargar): Promise<EntregasGuardadas> {
  const alEmpezar = vecesQueSalio()
  const descargadoEn = new Date().toISOString()
  // Antes de preguntar: todo lo que ya se había enviado viene en esta descarga.
  const enviadas = (await enviosDelCentro(centroId)).filter((e) => e.estado === 'enviado').map((e) => e.id)
  let sinPermiso: unknown = null
  const entregas = await descargarParaCelular(cliente, () =>
    cargar(cliente, centroId).catch((error: unknown) => {
      // Sin permiso puede ser una pausa que empezó a media descarga: primero se vuelve a revisar la cuenta.
      if ((error as { code?: string } | null)?.code !== SIN_PERMISO) throw error
      sinPermiso = error
      return []
    }),
  )
  if (sinPermiso) {
    await db.entregas.delete([centroId, personaId])
    throw sinPermiso
  }
  const todas: EntregasGuardadas = { centroId, personaId, descargadoEn, enviadas, entregas }
  // Si mientras tanto la persona salió, ya no se guarda.
  if (vecesQueSalio() === alEmpezar) await db.entregas.put({ ...todas, entregas: entregas.filter((e) => e.estado === 'programada') })
  return todas
}

// --- Leer --------------------------------------------------------------------------------------

/** La entrega como quedará cuando llegue ese envío. */
function aplicada(e: Entrega, envio: EnvioCola): Entrega {
  const { estado, fecha_efectiva, lineas, nota_cliente, nota_interna, fotos, origenes } = payloadDe(envio).p
  const seEntrego = estado === 'entregada'
  return {
    ...e,
    estado,
    fecha_efectiva,
    lineas: seEntrego ? lineas : e.pedidas,
    entregada_en: seEntrego ? (e.entregada_en ?? payloadDe(envio).enviadoEn ?? envio.creadoEn) : null,
    nota_cliente,
    nota_interna,
    fotos,
    origenes,
  }
}

/**
 * Lo descargado con lo que la persona registró y todavía no viene en la descarga. Uno que el servidor rechazó no cambia
 * la entrega: para los demás sigue como estaba. Si ya no viene en la lista, se dibuja como se veía al registrarla.
 */
export function combinarEntregas(descargadas: readonly Entrega[], envios: readonly EnvioCola[]): EntregaLocal[] {
  const porClave = new Map<string, EntregaLocal>(descargadas.map((e) => [claveEntrega(e), e]))
  const enOrden = [...envios].sort((a, b) => Number(b.estado === 'enviado') - Number(a.estado === 'enviado') || a.creadoEn.localeCompare(b.creadoEn))
  for (const envio of enOrden) {
    const clave = claveDe(envio)
    const base = porClave.get(clave) ?? payloadDe(envio).entrega
    if (envio.estado === 'error') porClave.set(clave, { ...base, envio })
    else porClave.set(clave, envio.estado === 'enviado' ? aplicada(base, envio) : { ...aplicada(base, envio), envio })
  }
  return [...porClave.values()].sort((a, b) => a.fecha_efectiva.localeCompare(b.fecha_efectiva) || a.nombre.localeCompare(b.nombre, 'es-MX'))
}

export interface EstadoEntregasCentro {
  entregas: EntregaLocal[]
  /** De cuándo es la lista (ISO). Nulo si nunca se ha descargado en este celular. */
  descargadoEn: string | null
  /** Todavía no hay nada que enseñar y se está buscando. */
  cargando: boolean
  /** La última descarga falló: lo guardado sigue a la vista. */
  error: boolean
  reintentar: () => void
}

/**
 * Las entregas de un centro: lo guardado al instante y, con señal, la lista de ahora, que también trae las resueltas y
 * solo se queda en la pantalla.
 */
export function useEntregasCentro(centroId: string, cargar: Cargar): EstadoEntregasCentro {
  const { cliente, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const enLinea = useEnLinea()
  const de = `${centroId}|${personaId ?? ''}`
  const [lectura, setLectura] = useState<{ de: string; copia: EntregasGuardadas | null; envios: EnvioCola[]; fallo: boolean } | null>(null)
  const [completa, setCompleta] = useState<{ de: string; lista: EntregasGuardadas } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)
  const { alEmpezar, alTerminar, revisar } = useDescargaTrasEnvio(() => setIntento((n) => n + 1))

  useEffect(() => {
    const s = liveQuery(async () => {
      const copia = (await db.entregas.get([centroId, personaId ?? ''])) ?? null
      return { copia, envios: (await enviosDelCentro(centroId)).filter((e) => esDeCola(e, personaId)) }
    }).subscribe({
      next: ({ copia, envios }) => {
        setLectura({ de, copia, envios, fallo: false })
        // Con una rechazada también se descarga otra vez: para corregirla hace falta ver lo que anotó la otra persona.
        const porTraer = envios.filter((e) => e.estado === 'error' || (e.estado === 'enviado' && !copia?.enviadas.includes(e.id)))
        revisar(porTraer.map((e) => `${e.id}/${e.intentos}`).sort().join())
      },
      error: () => setLectura({ de, copia: null, envios: [], fallo: true }),
    })
    return () => s.unsubscribe()
  }, [centroId, personaId, de, revisar])

  const clave = `${de}|${intento}`
  useEffect(() => {
    if (!cliente || !enLinea) return
    let activo = true
    alEmpezar()
    const terminar = (ok: boolean) => {
      setTerminada({ clave, ok })
      alTerminar(ok)
    }
    sincronizarEntregas(centroId, personaId ?? '', cliente, cargar).then(
      (lista) => {
        if (!activo) return
        setCompleta({ de, lista })
        terminar(true)
      },
      (error: unknown) => {
        if (!activo) return
        if ((error as { code?: string } | null)?.code === SIN_PERMISO) setCompleta(null)
        terminar(false)
      },
    )
    return () => {
      activo = false
    }
  }, [centroId, personaId, cliente, enLinea, cargar, de, clave, alEmpezar, alTerminar])

  const leida = lectura?.de === de ? lectura : null
  const lista = (completa?.de === de ? completa.lista : null) ?? leida?.copia ?? null
  const envios = leida?.envios.filter((e) => !(e.estado === 'enviado' && lista?.enviadas.includes(e.id))) ?? []
  const descargando = Boolean(cliente && enLinea) && terminada?.clave !== clave
  return {
    entregas: combinarEntregas(lista?.entregas ?? [], envios),
    descargadoEn: lista?.descargadoEn ?? null,
    cargando: !leida || (descargando && !lista && envios.length === 0),
    error: (leida?.fallo ?? false) || (terminada?.clave === clave && !terminada.ok),
    reintentar: () => setIntento((n) => n + 1),
  }
}

// --- Lo que no se ha enviado -------------------------------------------------------------------

/** Entregas de esta persona que faltan por enviar, de todos los centros, de la más antigua a la más nueva. */
export async function listarEntregasSinEnviar(personaId: string | undefined): Promise<EnvioCola[]> {
  const todos = await db.cola.where('estado').anyOf('pendiente', 'enviando', 'error').toArray()
  return todos.filter((e) => e.tipo === TIPO_ENTREGA && esDeCola(e, personaId)).sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
}

/** Las fotos nuevas de un envío, para abrirlo otra vez en el formulario. La que ya no está en el celular no viene. */
export async function fotosDeEntrega(envio: EnvioCola): Promise<FotoDeEntrega[]> {
  const fotos = await db.fotos.bulkGet(payloadDe(envio).fotoIds)
  return fotos.flatMap((f) => (f?.blob ? [{ id: f.id, blob: f.blob }] : []))
}

/** Borra del celular una entrega que el servidor rechazó, con sus fotos. La que espera o va en camino no se toca. */
export async function descartarEntrega(id: string): Promise<void> {
  await db.transaction('rw', [db.cola, db.fotos], async () => {
    const e = await db.cola.get(id)
    if (e?.tipo !== TIPO_ENTREGA || e.estado !== 'error') return
    await db.cola.delete(id)
    await db.fotos.where('colaId').equals(id).delete()
  })
}

/** Vuelve a poner en la cola una que el servidor rechazó. `sinFotos`: las nuevas se borran y la entrega va sin ellas. */
export async function reenviarEntrega(id: string, { sinFotos = false }: { sinFotos?: boolean } = {}): Promise<void> {
  await db.transaction('rw', [db.cola, db.fotos], async () => {
    const e = await db.cola.get(id)
    if (e?.tipo !== TIPO_ENTREGA || e.estado !== 'error') return
    const payload = sinFotos ? { ...payloadDe(e), fotoIds: [] } : payloadDe(e)
    await db.cola.update(id, { estado: 'pendiente', siguienteIntento: null, ultimoError: null, fotoRechazada: false, payload })
    if (sinFotos) await db.fotos.where('colaId').equals(id).delete()
  })
  void intentarEnviar().catch(() => undefined)
}
