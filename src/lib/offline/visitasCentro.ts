import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sumarDiasFecha } from '../dominio/fechas'
import { DIAS_VISITAS, diaDeVisita, type VisitaCentro } from '../dominio/visitasCentro'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { useSesion } from '../supabase/sesionContexto'
import { db, esDeCola, TIPO_VISITA, TIPO_VISITA_SALIDA, type EnvioCola, type PayloadRegistro, type VisitasGuardadas } from './db'
import { vecesQueSalio } from './borrarVisitas'
import { altaDe } from './dependencias'
import { siExiste, useDescargaTrasEnvio } from './operacion'
import { encolarRegistro } from './pendientesCentro'
import { useEnLinea } from './useEnLinea'

/**
 * Visitas al centro en el celular (RF-CEN-19): se registran y se ven sin señal, y salen solas al volver. La copia es de
 * cada persona, porque trae nombres: quien entra después en el mismo celular no los ve, y se borra al salir o al dejar de
 * ser responsable del centro (`borrarVisitas.ts`).
 */

export const COLUMNAS_VISITA =
  'id, centro_id, nombre, viene_de, otra_granja, ultima_granja, ultima_granja_el, desinfeccion, entro_en, salio_en'

const filaDe = (e: EnvioCola) => (e.payload as PayloadRegistro).fila

/** Guarda la entrada en el celular y pide un intento. */
export async function encolarVisita(v: Omit<VisitaCentro, 'salio_en'>, autorId: string | null): Promise<void> {
  const estuvo = v.otra_granja === 'si'
  await encolarRegistro(
    TIPO_VISITA,
    {
      ...v,
      nombre: v.nombre.trim(),
      viene_de: v.viene_de.trim(),
      ultima_granja: (estuvo && v.ultima_granja?.trim()) || null,
      ultima_granja_el: estuvo ? v.ultima_granja_el : null,
    },
    autorId,
  )
}

/** Guarda la salida con la hora de este momento. Espera a su entrada. */
export async function encolarSalida(v: Pick<VisitaCentro, 'id' | 'centro_id'>, autorId: string | null): Promise<void> {
  await encolarRegistro(TIPO_VISITA_SALIDA, { id: globalThis.crypto.randomUUID(), visita_id: v.id, centro_id: v.centro_id, salio_en: new Date().toISOString() }, autorId)
}

const enviosDelCentro = (centroId: string) =>
  db.cola.filter((e) => (e.tipo === TIPO_VISITA || e.tipo === TIPO_VISITA_SALIDA) && filaDe(e).centro_id === centroId).toArray()

/** Los días que pide el MVZ. Nulo: sin definir. */
export async function leerDiasOtraGranja(cliente: SupabaseClient): Promise<number | null> {
  const { data, error } = await cliente.from('ajustes_visitas').select('dias_otra_granja')
  if (error) throw error
  return (data?.[0] as { dias_otra_granja: number | null } | undefined)?.dias_otra_granja ?? null
}

/**
 * Descarga las de los últimos días en lugar de la copia anterior, y borra de la cola lo ya enviado, que también trae nombres:
 * lo que la base ya no regresa deja de estar en el celular. Si falla, o si la base todavía no tiene la tabla, todo sigue igual.
 */
export async function sincronizarVisitas(centroId: string, personaId: string, cliente: SupabaseClient, hoy: string): Promise<void> {
  const descargadoEn = new Date().toISOString()
  const alEmpezar = vecesQueSalio()
  // Antes de preguntar: todo lo que ya se había enviado viene en esta descarga.
  const enviadas = (await enviosDelCentro(centroId)).filter((e) => e.estado === 'enviado' && esDeCola(e, personaId)).map((e) => e.id)
  const datos = await siExiste(
    descargarParaCelular(cliente, async () => {
      const visitas = cliente.from('v_visitas_centro').select(COLUMNAS_VISITA).eq('centro_id', centroId)
      const [{ data, error }, diasOtraGranja] = await Promise.all([
        visitas.gte('entro_en', `${sumarDiasFecha(hoy, -DIAS_VISITAS)}T06:00:00Z`).order('entro_en', { ascending: false }),
        leerDiasOtraGranja(cliente),
      ])
      if (error) throw error
      return { visitas: data as unknown as VisitaCentro[], diasOtraGranja }
    }),
    null,
  )
  if (!datos || vecesQueSalio() !== alEmpezar) return
  await db.transaction('rw', [db.visitasCentro, db.cola], async () => {
    await db.visitasCentro.put({ centroId, personaId, descargadoEn, ...datos })
    await db.cola.bulkDelete(enviadas)
  })
}

/** Lo descargado con lo que esta persona registró y todavía no viene en la descarga, de la más nueva a la más vieja. */
export function combinarVisitas(copia: VisitasGuardadas | null, envios: readonly EnvioCola[], hoy: string): VisitaCentro[] {
  const porId = new Map((copia?.visitas ?? []).map((v) => [v.id, v]))
  for (const e of envios) if (e.tipo === TIPO_VISITA && !porId.has(e.id)) porId.set(e.id, { ...(filaDe(e) as unknown as VisitaCentro), salio_en: null })
  for (const e of envios) {
    // Una salida que el servidor rechazó no cuenta: para los demás sigue adentro.
    const v = e.tipo === TIPO_VISITA_SALIDA && e.estado !== 'error' ? porId.get(altaDe(e)) : undefined
    if (v && !v.salio_en) porId.set(v.id, { ...v, salio_en: String(filaDe(e).salio_en) })
  }
  const desde = sumarDiasFecha(hoy, -DIAS_VISITAS)
  return [...porId.values()].filter((v) => diaDeVisita(v) >= desde).sort((a, b) => Date.parse(b.entro_en) - Date.parse(a.entro_en))
}

export interface EstadoVisitasCentro {
  visitas: VisitaCentro[]
  diasOtraGranja: number | null
  /** Ya se bajaron alguna vez: sin esto, una lista vacía no quiere decir que no haya. */
  descargado: boolean
  cargando: boolean
  /** La última descarga falló: lo guardado sigue a la vista. */
  error: boolean
  reintentar: () => void
}

/** Las visitas de un centro: lo guardado al instante y, con señal, se refresca en segundo plano. */
export function useVisitasCentro(centroId: string | null, hoy: string): EstadoVisitasCentro {
  const { cliente, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id ?? ''
  const enLinea = useEnLinea()
  const de = `${centroId ?? ''}|${personaId}`
  const [lectura, setLectura] = useState<{ de: string; copia: VisitasGuardadas | null; envios: EnvioCola[] } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; ok: boolean } | null>(null)
  const [intento, setIntento] = useState(0)
  const { alEmpezar, alTerminar, revisar } = useDescargaTrasEnvio(() => setIntento((n) => n + 1))

  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(async () => ({
      copia: (await db.visitasCentro.get([centroId, personaId])) ?? null,
      envios: (await enviosDelCentro(centroId)).filter((e) => esDeCola(e, personaId)),
    })).subscribe({
      next: ({ copia, envios }) => {
        setLectura({ de, copia, envios })
        revisar(envios.filter((e) => e.estado === 'enviado').map((e) => e.id).sort().join())
      },
      error: () => setLectura({ de, copia: null, envios: [] }),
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
    sincronizarVisitas(centroId, personaId, cliente, hoy).then(
      () => terminar(true),
      () => terminar(false),
    )
    return () => {
      activo = false
    }
  }, [centroId, personaId, cliente, enLinea, hoy, clave, alEmpezar, alTerminar])

  const leida = lectura?.de === de ? lectura : null
  const visitas = leida ? combinarVisitas(leida.copia, leida.envios, hoy) : []
  const descargando = Boolean(centroId && cliente && enLinea) && terminada?.clave !== clave
  return {
    visitas,
    diasOtraGranja: leida?.copia?.diasOtraGranja ?? null,
    descargado: Boolean(leida?.copia),
    cargando: centroId !== null && (!leida || (descargando && !leida.copia && visitas.length === 0)),
    error: terminada?.clave === clave && !terminada.ok,
    reintentar: () => setIntento((n) => n + 1),
  }
}
