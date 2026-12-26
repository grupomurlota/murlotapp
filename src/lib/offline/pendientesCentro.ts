import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sumarDiasFecha } from '../dominio/fechas'
import { combinarIncidencias, type CambioIncidencia, type Incidencia } from '../dominio/incidencias'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { useSesion } from '../supabase/sesionContexto'
import { db, esDeCola, esRegistro, TIPO_INCIDENCIA, TIPO_INCIDENCIA_CAMBIO, type EnvioCola, type PayloadRegistro } from './db'
import { pendienteDelCambio } from './dependencias'
import { siExiste, useDescargaTrasEnvio } from './operacion'
import { intentarEnviar } from './sincronizar'
import { useEnLinea } from './useEnLinea'

/**
 * Pendientes del centro en el celular (RF-CEN-16): lo que falta, lo que hay que enviar y lo que hay que arreglar.
 *
 * Agregar uno o cambiarlo lo guarda en la tabla `cola` y el motor lo manda cuando hay señal (idempotente por id). Lo
 * descargado va aparte de la operación del centro: si aquí algo falla, lo demás se descarga igual. No confundir con
 * «Por enviar», que es lo que espera señal.
 */

/** Los cerrados se siguen viendo estos días. */
export const DIAS_CERRADOS = 14
/**
 * SUPUESTO: los últimos cambios del centro que se guardan para la historia. Si uno viejo no cabe, el estado no se
 * afecta: ya viene en la fila del pendiente.
 */
const CAMBIOS_GUARDADOS = 500

const COLUMNAS = [
  'id', 'centro_id', 'area_id', 'categoria', 'texto', 'cantidad', 'para_el', 'prioridad', 'le_toca_a', 'estado', 'foto_ruta',
  'abierta_el', 'cerrada_el', 'creado_por',
] as const satisfies readonly (keyof Incidencia)[]
const COLUMNAS_CAMBIO = [
  'id', 'incidencia_id', 'centro_id', 'estado', 'prioridad', 'le_toca_a', 'nota', 'hecho_en', 'creado_por',
] as const satisfies readonly (keyof CambioIncidencia)[]

const payloadDe = (e: EnvioCola) => e.payload as PayloadRegistro
const incidenciaDe = (e: EnvioCola) => payloadDe(e).fila as unknown as Incidencia
const cambioDe = (e: EnvioCola) => payloadDe(e).fila as unknown as CambioIncidencia

// --- Guardar -----------------------------------------------------------------------------------

/** Guarda el envío y pide un intento. Repetirlo no duplica; si el servidor lo había rechazado, lo reemplaza. */
async function encolar(tipo: string, fila: Record<string, unknown> & { id: string }, autorId: string | null, fotoId: string | null): Promise<void> {
  await db.transaction('rw', [db.cola, db.fotos], async () => {
    const actual = await db.cola.get(fila.id)
    if (actual && actual.estado !== 'error') return
    const payload: PayloadRegistro = { autorId, fila: { ...fila, creado_por: autorId }, fotoId }
    await db.cola.put({
      id: fila.id,
      tipo,
      payload,
      intentos: actual?.intentos ?? 0,
      estado: 'pendiente',
      ultimoError: null,
      siguienteIntento: null,
      creadoEn: actual?.creadoEn ?? new Date().toISOString(),
    })
    if (fotoId) await db.fotos.update(fotoId, { colaId: fila.id })
  })
  void intentarEnviar().catch(() => undefined)
}

/** Solo las columnas de la tabla: lo que la pantalla traiga de más no llega al servidor. */
function soloColumnas<T extends object>(fila: T, columnas: readonly (keyof T & string)[]): Record<string, unknown> {
  return Object.fromEntries(columnas.map((c) => [c, fila[c] ?? null]))
}

/** Agrega un pendiente del centro. La foto ya debe estar guardada en el celular (`guardarFoto`). */
export async function encolarIncidencia(i: Incidencia, fotoId: string | null, autorId: string | null): Promise<void> {
  const texto = i.texto.trim()
  if (!i.id || !i.centro_id || !i.abierta_el || !texto) throw new Error('Al pendiente le falta el centro, el día o qué hace falta.')
  const fila = { ...soloColumnas(i, COLUMNAS), id: i.id, texto, cantidad: i.cantidad?.trim() || null, estado: 'abierta', cerrada_el: null, foto_ruta: null }
  await encolar(TIPO_INCIDENCIA, fila, autorId, fotoId)
}

/** Guarda un cambio a un pendiente: estado, prioridad, a quién le toca o una nota. Sale después de su pendiente. */
export async function encolarCambioIncidencia(c: CambioIncidencia, autorId: string | null): Promise<void> {
  const nota = c.nota?.trim() || null
  if (!c.id || !c.incidencia_id || !c.centro_id || !c.hecho_en) throw new Error('Al cambio le falta el pendiente, el centro o la hora.')
  if (!c.estado && !c.prioridad && !c.le_toca_a && !nota) throw new Error('El cambio no trae nada nuevo.')
  if (c.estado === 'cancelada' && !nota) throw new Error('Para cancelar hace falta una nota.')
  await encolar(TIPO_INCIDENCIA_CAMBIO, { ...soloColumnas(c, COLUMNAS_CAMBIO), id: c.id, nota }, autorId, null)
}

// --- Descargar ---------------------------------------------------------------------------------

async function registrosDelCentro(centroId: string): Promise<EnvioCola[]> {
  return db.cola.filter((e) => esRegistro(e) && payloadDe(e).fila.centro_id === centroId).toArray()
}

async function filas<T>(consulta: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await consulta
  if (error) throw error
  return (data ?? []) as T[]
}

/**
 * Descarga los abiertos, los cerrados hace poco y sus cambios. Si falla, la copia anterior sigue; si la base todavía
 * no tiene la tabla, no hace nada.
 */
export async function sincronizarPendientesCentro(centroId: string, cliente: SupabaseClient, hoy: string): Promise<void> {
  const sincronizadoEn = new Date().toISOString()
  // Antes de preguntar: todo lo que ya se había enviado viene en esta descarga. No se compara la hora, que puede corregirse.
  const enviadas = (await registrosDelCentro(centroId)).filter((e) => e.estado === 'enviado').map((e) => e.id)
  const consulta = () => cliente.from('incidencias').select(COLUMNAS.join(', ')).eq('centro_id', centroId)
  const datos = await siExiste(
    descargarParaCelular(cliente, async () => {
      const [abiertas, cerradas] = await Promise.all([
        filas<Incidencia>(consulta().is('cerrada_el', null)),
        filas<Incidencia>(consulta().gte('cerrada_el', sumarDiasFecha(hoy, -DIAS_CERRADOS))),
      ])
      // Los cambios se piden al final: uno que llegue a media descarga se pone encima de la fila, nunca al revés.
      const cambios = await filas<CambioIncidencia>(
        cliente
          .from('incidencias_cambios')
          .select(COLUMNAS_CAMBIO.join(', '))
          .eq('centro_id', centroId)
          .order('hecho_en', { ascending: false })
          .limit(CAMBIOS_GUARDADOS),
      )
      const incidencias = [...new Map([...abiertas, ...cerradas].map((i) => [i.id, i])).values()]
      const ids = new Set(incidencias.map((i) => i.id))
      return { incidencias, cambios: cambios.filter((c) => ids.has(c.incidencia_id)) }
    }),
    null,
  )
  if (datos) await db.pendientesCentro.put({ centroId, sincronizadoEn, enviadas, ...datos })
}

// --- Leer --------------------------------------------------------------------------------------

interface Lectura {
  incidencias: Incidencia[]
  cambios: CambioIncidencia[]
  sinEnviar: Set<string>
  /** ¿Ya se descargó alguna vez? */
  descargado: boolean
  /** Lo que se envió y falta en la última descarga (ver `useDescargaTrasEnvio`). */
  sinDescargar: string
}

/**
 * Lo descargado con lo que la persona guardó y todavía no viene en la descarga. Un cambio que el servidor rechazó se ve
 * en la historia, pero ya no mueve el pendiente: para los demás sigue como estaba.
 */
export async function leerPendientesCentro(centroId: string, personaId: string | null | undefined): Promise<Lectura> {
  const [guardado, registros] = await Promise.all([db.pendientesCentro.get(centroId), registrosDelCentro(centroId)])
  const yaContadas = new Set(guardado?.enviadas)
  const locales = registros.filter((e) => esDeCola(e, personaId) && !(e.estado === 'enviado' && yaContadas.has(e.id)))
  const altas = locales.filter((e) => e.tipo === TIPO_INCIDENCIA)
  const descargados = guardado?.cambios ?? []
  const conocidos = new Set(descargados.map((c) => c.id))
  const cambiosLocales = locales.filter((e) => e.tipo === TIPO_INCIDENCIA_CAMBIO && !conocidos.has(e.id))
  const vigentes = cambiosLocales.filter((e) => e.estado !== 'error')

  const sinEnviar = new Set<string>()
  for (const e of locales) {
    if (e.estado === 'enviado') continue
    sinEnviar.add(e.id)
    if (e.tipo === TIPO_INCIDENCIA_CAMBIO) sinEnviar.add(pendienteDelCambio(e))
  }
  return {
    incidencias: combinarIncidencias(guardado?.incidencias ?? [], altas.map(incidenciaDe), [...descargados, ...vigentes.map(cambioDe)]),
    cambios: [...descargados, ...cambiosLocales.map(cambioDe)].sort((a, b) => Date.parse(a.hecho_en) - Date.parse(b.hecho_en)),
    sinEnviar,
    descargado: guardado !== undefined,
    sinDescargar: locales.filter((e) => e.estado === 'enviado').map((e) => e.id).sort().join(),
  }
}

export interface EstadoPendientesCentro {
  /** Abiertos y cerrados hace poco, sin orden (ver `ordenarIncidencias`). */
  incidencias: Incidencia[]
  /** Del más viejo al más nuevo. */
  cambios: CambioIncidencia[]
  /** Ids con algo que no ha llegado al servidor: el pendiente (él o uno de sus cambios) y cada cambio. */
  sinEnviar: Set<string>
  /** Ya se bajaron alguna vez: sin esto, una lista vacía no quiere decir que no haya. */
  descargado: boolean
  /** Todavía no hay nada que enseñar y se está buscando. */
  cargando: boolean
  /** La última descarga falló: lo guardado sigue a la vista. */
  error: boolean
  reintentar: () => void
}

const NADA: Set<string> = new Set()

/** Los pendientes del centro: lo guardado al instante y, con señal, se refresca en segundo plano. */
export function usePendientesCentro(centroId: string | null, hoy: string): EstadoPendientesCentro {
  const { cliente, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const enLinea = useEnLinea()
  const de = `${centroId ?? ''}|${personaId ?? ''}`
  const [lectura, setLectura] = useState<{ de: string; datos: Lectura | null } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)
  const { alEmpezar, alTerminar, revisar } = useDescargaTrasEnvio(() => setIntento((n) => n + 1))

  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(() => leerPendientesCentro(centroId, personaId)).subscribe({
      next: (datos) => {
        setLectura({ de, datos })
        revisar(datos.sinDescargar)
      },
      error: () => setLectura({ de, datos: null }),
    })
    return () => s.unsubscribe()
  }, [centroId, personaId, de, revisar])

  const clave = `${de}|${hoy}|${intento}`
  useEffect(() => {
    if (!centroId || !cliente || !enLinea) return
    let activo = true
    alEmpezar()
    const terminar = (ok: boolean) => {
      if (!activo) return
      setTerminada({ clave, ok })
      alTerminar(ok)
    }
    sincronizarPendientesCentro(centroId, cliente, hoy).then(
      () => terminar(true),
      () => terminar(false),
    )
    return () => {
      activo = false
    }
  }, [centroId, cliente, enLinea, hoy, clave, alEmpezar, alTerminar])

  const leida = lectura?.de === de ? lectura : null
  const datos = leida?.datos ?? null
  const descargando = Boolean(centroId && cliente && enLinea) && terminada?.clave !== clave
  return {
    incidencias: datos?.incidencias ?? [],
    cambios: datos?.cambios ?? [],
    sinEnviar: datos?.sinEnviar ?? NADA,
    descargado: datos?.descargado ?? false,
    cargando: centroId !== null && (!leida || (descargando && !datos?.descargado && !datos?.incidencias.length)),
    error: (leida !== null && !datos) || (terminada?.clave === clave && !terminada.ok),
    reintentar: () => setIntento((n) => n + 1),
  }
}

// --- Lo que no se ha enviado -------------------------------------------------------------------

/** Pendientes y cambios de esta persona que faltan por enviar, de todos los centros, del más antiguo al más nuevo. */
export async function listarRegistrosSinEnviar(personaId: string | undefined): Promise<EnvioCola[]> {
  const todos = await db.cola.where('estado').anyOf('pendiente', 'enviando', 'error').toArray()
  return todos.filter((e) => esRegistro(e) && esDeCola(e, personaId)).sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
}

/** El pendiente de cada uno de esos envíos, por su id: el que se agregó o al que se le hizo el cambio. Falta si el celular no lo tiene. */
export async function pendientesDeRegistros(envios: readonly EnvioCola[]): Promise<Map<string, Incidencia>> {
  if (envios.length === 0) return new Map()
  const ids = envios.map((e) => (e.tipo === TIPO_INCIDENCIA ? e.id : pendienteDelCambio(e)))
  const guardados = (await db.pendientesCentro.toArray()).flatMap((p) => p.incidencias)
  const altas = (await db.cola.bulkGet(ids)).filter((e) => e?.tipo === TIPO_INCIDENCIA).map((e) => incidenciaDe(e!))
  const porId = new Map([...guardados, ...altas].map((i) => [i.id, i]))
  return new Map(envios.flatMap((e, i) => (porId.has(ids[i]!) ? [[e.id, porId.get(ids[i]!)!] as const] : [])))
}

/**
 * Borra del celular algo que el servidor rechazó; lo que va en camino no se toca. Con un pendiente se van su foto y los
 * cambios que lo esperaban, también los de otra persona: sin él, el servidor nunca los aceptaría.
 */
export async function descartarRegistro(id: string): Promise<void> {
  await db.transaction('rw', [db.cola, db.fotos], async () => {
    const e = await db.cola.get(id)
    if (!e || !esRegistro(e) || e.estado !== 'error') return
    const cambios =
      e.tipo === TIPO_INCIDENCIA
        ? await db.cola.filter((x) => x.tipo === TIPO_INCIDENCIA_CAMBIO && x.estado !== 'enviado' && pendienteDelCambio(x) === id).primaryKeys()
        : []
    await db.cola.bulkDelete([id, ...cambios])
    await db.fotos.where('colaId').equals(id).delete()
  })
}

/** Vuelve a poner en la cola algo que el servidor rechazó. `sinFoto`: la foto se borra y el pendiente va sin ella. */
export async function reenviarRegistro(id: string, { sinFoto = false }: { sinFoto?: boolean } = {}): Promise<void> {
  await db.transaction('rw', [db.cola, db.fotos], async () => {
    const e = await db.cola.get(id)
    if (!e || !esRegistro(e) || e.estado !== 'error') return
    const payload = sinFoto ? { ...payloadDe(e), fotoId: null, fila: { ...payloadDe(e).fila, foto_ruta: null } } : payloadDe(e)
    await db.cola.update(id, { estado: 'pendiente', siguienteIntento: null, ultimoError: null, fotoRechazada: false, payload })
    if (sinFoto) await db.fotos.where('colaId').equals(id).delete()
  })
  void intentarEnviar().catch(() => undefined)
}
