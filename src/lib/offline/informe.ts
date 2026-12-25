import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { diaDeLaSemana, sumarDiasFecha } from '../dominio/fechas'
import { corteDelInforme } from '../dominio/informe'
import type { InformeSemanal } from '../mando/informe'
import { descargarParaCelular } from '../supabase/estadoAcceso'
import { useSesion } from '../supabase/sesionContexto'
import { fechaHoyMexico } from '../supabase/tipos'
import { db, type InformeGuardado } from './db'
import { siExiste } from './operacion'
import { useEnLinea } from './useEnLinea'

/**
 * El informe semanal en el celular (RF-CEN-15): se descarga con señal y se revisa y se firma sin ella. Las cifras son
 * las que calculó la base; aquí no se calcula nada. Las fotos no se guardan.
 */

/** Cuántos informes de un centro guarda cada persona. */
const CORTES_GUARDADOS = 2
/** La copia que se baja sola no se repite antes de este tiempo. La pantalla del informe siempre pide la de ahora. */
const COPIA_RECIENTE_MS = 60 * 60_000
/** La base dice que esta persona no puede leerlo. */
const SIN_PERMISO = '42501'

const codigoDe = (error: unknown) => (error as { code?: string } | null)?.code

export async function leerInforme(centroId: string, corte: string, personaId: string | null | undefined): Promise<InformeGuardado | undefined> {
  return db.informes.get([centroId, personaId ?? '', corte])
}

/**
 * Descarga el informe de un corte y lo guarda, junto con el del otro corte más reciente. Nulo si la base todavía no
 * tiene la función. Si falla, la copia anterior sigue; solo se borra si la base dice que ya no puede leerlo.
 */
export async function descargarInforme(
  centroId: string,
  corte: string,
  cliente: SupabaseClient,
  personaId: string | null | undefined,
): Promise<InformeGuardado | null> {
  const persona = personaId ?? ''
  const descargadoEn = new Date().toISOString()
  const respuesta = await siExiste(
    descargarParaCelular(cliente, async () => {
      const { data, error } = await cliente.rpc('informe_semanal', { p_centro: centroId, p_corte: corte })
      // Sin permiso puede ser una pausa que empezó a media descarga: primero se vuelve a revisar la cuenta.
      if (error && error.code !== SIN_PERMISO) throw error
      return { informe: data as InformeSemanal | null, error }
    }),
    null,
  )
  if (!respuesta) return null
  if (respuesta.error) {
    await db.informes.where({ centroId, personaId: persona }).delete()
    throw respuesta.error
  }
  if (!respuesta.informe?.actual) throw new Error('La base no mandó el informe.')

  const nuevo: InformeGuardado = { centroId, personaId: persona, corte, informe: respuesta.informe, descargadoEn }
  return db.transaction('rw', db.informes, async () => {
    // Dos descargas a la vez: se queda la más nueva, aunque la otra conteste al final.
    const previo = await leerInforme(centroId, corte, persona)
    if (previo && Date.parse(previo.informe.actual.calculado_en) > Date.parse(nuevo.informe.actual.calculado_en)) return previo
    await db.informes.put(nuevo)
    const cortes = (await db.informes.where({ centroId, personaId: persona }).toArray()).map((i) => i.corte).sort()
    await db.informes.bulkDelete(cortes.slice(0, -CORTES_GUARDADOS).map((c) => [centroId, persona, c]))
    return nuevo
  })
}

/** El corte que conviene tener en el celular: el viernes, el de mañana; de sábado a lunes, el que se firma. Otro día, nulo. */
export function corteParaDescargar(hoy: string): string | null {
  const dia = diaDeLaSemana(hoy)
  if (dia === 5) return sumarDiasFecha(hoy, 1)
  return dia === 6 || dia <= 1 ? corteDelInforme(hoy) : null
}

/** Baja sola la copia cuando se acerca la firma, para que el sábado se pueda firmar sin señal. Con `centroId` nulo no hace nada. */
export function useInformeAdelantado(centroId: string | null): void {
  const { cliente, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const enLinea = useEnLinea()
  const corte = corteParaDescargar(fechaHoyMexico())
  useEffect(() => {
    if (!centroId || !cliente || !enLinea || !corte) return
    let activo = true
    const bajar = async () => {
      const copia = await leerInforme(centroId, corte, personaId)
      if (!activo || (copia && Date.now() - Date.parse(copia.descargadoEn) < COPIA_RECIENTE_MS)) return
      await descargarInforme(centroId, corte, cliente, personaId)
    }
    // Si falla no se avisa: nadie lo pidió, y la pantalla del informe lo vuelve a intentar.
    bajar().catch(() => undefined)
    return () => {
      activo = false
    }
  }, [centroId, cliente, enLinea, corte, personaId])
}

export interface EstadoInforme {
  informe: InformeSemanal | null
  /** De cuándo es lo que se ve (ISO). */
  descargadoEn: string | null
  /** Todavía no hay nada que enseñar y se está buscando. */
  cargando: boolean
  /** Se está pidiendo el de ahora; mientras, se ve la copia. */
  actualizando: boolean
  /** La última descarga falló: si hay copia, sigue a la vista. */
  error: boolean
  /** Lo que se ve se acaba de descargar: no es una copia de antes. */
  fresco: boolean
  /** Falso si la base todavía no tiene el informe. */
  disponible: boolean
  reintentar: () => void
}

/** El informe de un corte: la copia del celular al instante y, con señal, el de ahora. */
export function useInforme(centroId: string | null, corte: string): EstadoInforme {
  const { cliente, sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const enLinea = useEnLinea()
  const [intento, setIntento] = useState(0)
  const de = `${centroId ?? ''}|${personaId ?? ''}|${corte}`
  const clave = `${de}|${intento}`
  const [lectura, setLectura] = useState<{ de: string; copia: InformeGuardado | null } | null>(null)
  // Un corte más viejo que los guardados no se queda en el celular, pero sí se ve.
  const [descargado, setDescargado] = useState<{ de: string; copia: InformeGuardado } | null>(null)
  const [terminada, setTerminada] = useState<{ clave: string; resultado: 'ok' | 'error' | 'no_existe' } | null>(null)

  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(() => leerInforme(centroId, corte, personaId)).subscribe({
      next: (copia) => setLectura({ de, copia: copia ?? null }),
      error: () => setLectura({ de, copia: null }),
    })
    return () => s.unsubscribe()
  }, [centroId, corte, personaId, de])

  useEffect(() => {
    if (!centroId || !cliente || !enLinea) return
    let activo = true
    descargarInforme(centroId, corte, cliente, personaId).then(
      (copia) => {
        if (!activo) return
        if (copia) setDescargado({ de, copia })
        setTerminada({ clave, resultado: copia ? 'ok' : 'no_existe' })
      },
      (error: unknown) => {
        if (!activo) return
        if (codigoDe(error) === SIN_PERMISO) setDescargado(null)
        setTerminada({ clave, resultado: 'error' })
      },
    )
    return () => {
      activo = false
    }
  }, [centroId, corte, cliente, enLinea, personaId, de, clave])

  const leida = lectura?.de === de
  const copia = (leida ? lectura.copia : null) ?? (descargado?.de === de ? descargado.copia : null)
  const resultado = terminada?.clave === clave ? terminada.resultado : null
  const actualizando = Boolean(centroId && cliente && enLinea) && resultado === null
  return {
    informe: copia?.informe ?? null,
    descargadoEn: copia?.descargadoEn ?? null,
    cargando: centroId !== null && !copia && (!leida || actualizando),
    actualizando,
    error: resultado === 'error',
    fresco: resultado === 'ok',
    disponible: resultado !== 'no_existe',
    reintentar: () => setIntento((n) => n + 1),
  }
}
