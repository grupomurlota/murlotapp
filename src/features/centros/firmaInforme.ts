import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { diaDeLaSemana, sumarDiasFecha } from '../../lib/dominio/fechas'
import { corteDelInforme, rangoDelInforme } from '../../lib/dominio/informe'
import type { CatalogoRed } from '../../lib/mando/cumplimiento'
import { faltantesDeLaSemana, type FaltantesSemana, type FirmaInforme, type InformeSemanal } from '../../lib/mando/informe'
import type { CatalogoCentro } from '../../lib/offline/cache'
import { leerCapturaLocal, listarCapturasEntre } from '../../lib/offline/cola'
import type { CapturaLocal } from '../../lib/offline/db'
import { leerInforme, useInforme } from '../../lib/offline/informe'
import { idTarea } from '../../lib/routines/tareas'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { CentroResumen } from '../../lib/supabase/tipos'

/** Revisar y firmar el informe semanal en Centros (RF-CEN-15): qué corte toca y cómo va su firma. */

export const RUTINA_INFORME = 'R-21'

/** El id de la firma de un corte: el mismo en todos los celulares, para que nunca haya dos. */
export const idFirma = (centroId: string, corte: string) => idTarea(centroId, RUTINA_INFORME, corte)
export const rutaInforme = (corte: string) => `/centros/informe/${corte}`
export const rutaFirmar = (corte: string) => `${rutaInforme(corte)}/firmar`

/** ¿Es la firma de un corte? Una suelta, sin su tarea, se abre como cualquier captura para no perderla. */
export function esFirmaDeCorte(c: Pick<CapturaLocal, 'plantillaCodigo' | 'tareaId' | 'centroId' | 'fecha'>): boolean {
  return c.plantillaCodigo === RUTINA_INFORME && c.fecha === corteDelInforme(c.fecha) && c.tareaId === idFirma(c.centroId, c.fecha)
}

/** El corte más nuevo que se puede ver: el viernes, el de mañana, que todavía no se firma. */
export function ultimoCorte(hoy: string): string {
  return diaDeLaSemana(hoy) === 5 ? sumarDiasFecha(hoy, 1) : corteDelInforme(hoy)
}

/** El corte de una dirección: un día cualquiera se ajusta a su sábado. Nulo si no es una fecha o pasa de `tope`. */
export function corteDeRuta(texto: string | null | undefined, hoy: string, tope: string = ultimoCorte(hoy)): string | null {
  if (!texto || !/^\d{4}-\d{2}-\d{2}$/.test(texto) || sumarDiasFecha(texto, 0) !== texto) return null
  const corte = corteDelInforme(texto)
  return corte <= tope ? corte : null
}

/**
 * - `falta`: nadie la ha firmado. Una enviada con «No» no es firma.
 * - `sin_confirmar`: la rutina ya se envió desde otro celular y aquí todavía no se sabe si con «Sí».
 */
export type EstadoFirma = 'firmada' | 'por_enviar' | 'con_error' | 'sin_confirmar' | 'falta'

interface DatosFirma {
  /** La de `informe_semanal`. */
  firma: FirmaInforme | null | undefined
  /** La captura de la firma en este celular. */
  local: CapturaLocal | null | undefined
  /** El catálogo dice que la rutina ya está enviada. */
  enServidor: boolean
  /** El informe se acaba de descargar: si no trae firma, no la hay. */
  fresco: boolean
}

const dijoSi = (c: CapturaLocal) => c.datos.firma === true

/** Lo contestado con «No» en este celular, ya enviado o en la cola: se vuelve a abrir para firmar. */
export const dijoNo = (c: CapturaLocal | null | undefined): boolean => Boolean(c && c.estado !== 'borrador' && c.estado !== 'error' && !dijoSi(c))

export function estadoFirma({ firma, local, enServidor, fresco }: DatosFirma): EstadoFirma {
  if (local?.estado === 'error') return 'con_error'
  if (firma) return 'firmada'
  if (local && local.estado !== 'borrador' && dijoSi(local)) return local.estado === 'enviada' ? 'firmada' : 'por_enviar'
  // Un borrador de algo que ya se envió desde aquí es la corrección de un «No».
  if (enServidor && !fresco && !dijoNo(local) && !local?.enviadaEn) return 'sin_confirmar'
  return 'falta'
}

/** ¿El celular ya sabe que esa rutina llegó al servidor? */
export function firmaEnServidor(catalogo: CatalogoCentro | null, centroId: string, corte: string): boolean {
  const estado = catalogo?.tareas.find((t) => t.id === idFirma(centroId, corte))?.estado
  return estado === 'enviada' || estado === 'revisada'
}

/**
 * Cómo va la firma de un corte, para Hoy: con lo del celular y, solo si no alcanza para saberlo, con una descarga
 * del informe. Nulo mientras se lee o con `centroId` nulo.
 */
export function useEstadoFirma(centroId: string | null, corte: string, catalogo: CatalogoCentro | null): EstadoFirma | null {
  const { sesion, persona } = useSesion()
  const personaId = sesion?.user?.id ?? persona?.id
  const de = `${centroId ?? ''}|${personaId ?? ''}|${corte}`
  const [lectura, setLectura] = useState<{ de: string; local?: CapturaLocal; firma?: FirmaInforme | null } | null>(null)
  useEffect(() => {
    if (!centroId) return
    const s = liveQuery(async () => ({
      local: await leerCapturaLocal(idFirma(centroId, corte)),
      firma: (await leerInforme(centroId, corte, personaId))?.informe.firma,
    })).subscribe({ next: (x) => setLectura({ de, ...x }), error: () => undefined })
    return () => s.unsubscribe()
  }, [centroId, corte, personaId, de])

  const leido = centroId !== null && lectura?.de === de ? lectura : null
  const enServidor = centroId !== null && firmaEnServidor(catalogo, centroId, corte)
  const conLoGuardado = leido && estadoFirma({ firma: leido.firma, local: leido.local, enServidor, fresco: false })
  const { informe, fresco } = useInforme(conLoGuardado === 'sin_confirmar' ? centroId : null, corte)
  if (!leido || conLoGuardado !== 'sin_confirmar' || !fresco) return conLoGuardado
  return estadoFirma({ firma: informe?.firma, local: leido.local, enServidor, fresco })
}

export interface SemanaEnCelular {
  /** La firma del corte, en cualquier estado. */
  firma: CapturaLocal | null
  /** Las demás capturas de los días del informe hechas en este celular. */
  capturas: CapturaLocal[]
}

/** Lo de un informe que hay en este celular, en vivo. Nulo mientras se lee. */
export function useSemanaEnCelular(centroId: string | null, corte: string): SemanaEnCelular | null {
  const de = `${centroId ?? ''}|${corte}`
  const [lectura, setLectura] = useState<{ de: string; valor: SemanaEnCelular } | null>(null)
  useEffect(() => {
    if (!centroId) return
    const { desde, hasta } = rangoDelInforme(corte)
    const s = liveQuery(async () => ({
      firma: (await leerCapturaLocal(idFirma(centroId, corte))) ?? null,
      // La semana empieza el día en que se entrega el informe anterior: su firma no es de esta.
      capturas: (await listarCapturasEntre(centroId, desde, hasta)).filter((c) => c.plantillaCodigo !== RUTINA_INFORME),
    })).subscribe({ next: (valor) => setLectura({ de, valor }), error: () => undefined })
    return () => s.unsubscribe()
  }, [centroId, corte, de])
  return lectura?.de === de ? lectura.valor : null
}

/** Terminadas y sin llegar al servidor, también las que tienen error. */
export const sinEnviar = (capturas: readonly CapturaLocal[]) => capturas.filter((c) => c.estado !== 'borrador' && c.estado !== 'enviada')

/** Las rutinas que faltaron, contando lo que este celular ya envió después de descargar el informe y lo que sigue en la cola. */
export function faltantesEnCentro(catalogo: CatalogoCentro, centro: CentroResumen, corte: string, informe: InformeSemanal, capturas: readonly CapturaLocal[]): FaltantesSemana {
  const red: CatalogoRed = {
    centros: [centro],
    modulos: catalogo.modulos,
    areas: catalogo.areas,
    parvadas: catalogo.parvadas,
    planSemanal: catalogo.planSemanal,
    plantillas: [...catalogo.plantillas, ...catalogo.plantillasAnteriores],
  }
  const enviadas = capturas.flatMap((c) =>
    c.estado === 'enviada' && c.tareaId ? [{ id: c.tareaId, fecha: c.fecha, codigo: c.plantillaCodigo, estado: 'enviada', motivo_omision: null }] : [],
  )
  const porEnviar = new Set(sinEnviar(capturas).flatMap((c) => c.tareaId ?? []))
  return faltantesDeLaSemana(red, centro, corte, [...informe.tareas, ...enviadas], informe.arranque, porEnviar)
}
