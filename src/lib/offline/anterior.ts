import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '../supabase/cliente'
import { db as baseLocal, type BaseMurlotApp, type CapturaAnteriorGuardada, type CapturaLocal } from './db'

/**
 * «Ayer» para comparar sin señal (RF-CEN-07: aviso cuando los números son idénticos al día anterior).
 *
 * Busca la captura más reciente de la misma rutina y la misma área o parvada con fecha anterior:
 * 1. en las capturas del celular (las enviadas se conservan 7 días; también cuentan las pendientes),
 * 2. en la tabla `anteriores` (última captura conocida por rutina y área o parvada),
 * 3. si hay señal, en `capturas` del servidor (sin relaciones anidadas en el select).
 * Gana la de fecha más reciente.
 *
 * SUPUESTO: «la misma rutina» es el mismo código (R-02) aunque cambie la versión de la plantilla. En el
 * servidor se busca por `plantilla_id`, con los de todas las versiones guardadas en el celular.
 * SUPUESTO: «anterior» es de una fecha estrictamente menor (no otra captura del mismo día).
 */

export interface ConsultaAnterior {
  plantillaId: string
  /** Código de la rutina (R-02). Si no viene, se busca en las plantillas guardadas. */
  plantillaCodigo?: string
  areaId: string | null
  parvadaId: string | null
  /** `AAAA-MM-DD` de la captura que se está haciendo. */
  fecha: string
}

export interface OpcionesAnterior {
  base?: BaseMurlotApp
  /** Cliente del servidor; nulo = solo lo del celular. */
  cliente?: SupabaseClient | null
  /** ¿Hay señal? Por omisión, `navigator.onLine`. */
  enLinea?: boolean
  /** Tiempo máximo para la consulta al servidor (el formulario no se queda esperando). */
  tiempoLimiteMs?: number
}

interface Candidata {
  fecha: string
  capturadoEn: string
  datos: Record<string, unknown>
}

export function claveAnterior(rutina: string, areaId: string | null, parvadaId: string | null): string {
  return `${rutina}|${areaId ?? ''}|${parvadaId ?? ''}`
}

function masReciente(a: Candidata | null, b: Candidata | null): Candidata | null {
  if (!a) return b
  if (!b) return a
  if (a.fecha !== b.fecha) return a.fecha > b.fecha ? a : b
  return a.capturadoEn >= b.capturadoEn ? a : b
}

/** Guarda una captura como «la última conocida» de su rutina y área o parvada (si es más reciente). */
export async function guardarAnterior(base: BaseMurlotApp, captura: CapturaLocal): Promise<void> {
  // Por código (sirve aunque cambie la versión) y por id de plantilla (por si no se conoce el código).
  const claves = new Set([captura.plantillaCodigo, captura.plantillaId].filter(Boolean))
  for (const rutina of claves) {
    await guardarSiEsMasReciente(base, claveAnterior(rutina, captura.areaId, captura.parvadaId), captura)
  }
}

async function guardarSiEsMasReciente(base: BaseMurlotApp, clave: string, candidata: Candidata): Promise<void> {
  const actual = await base.anteriores.get(clave)
  const nueva: CapturaAnteriorGuardada = { clave, fecha: candidata.fecha, capturadoEn: candidata.capturadoEn, datos: candidata.datos }
  if (masReciente(actual ?? null, nueva) === nueva) await base.anteriores.put(nueva)
}

async function delServidor(
  cliente: SupabaseClient,
  consulta: ConsultaAnterior,
  /** Ids de todas las versiones de la rutina. */
  versiones: string[],
  tiempoLimiteMs: number,
): Promise<Candidata | null> {
  let q = cliente
    .from('capturas')
    .select('fecha, datos, capturado_en')
    .in('plantilla_id', versiones)
    .lt('fecha', consulta.fecha)
  q = consulta.areaId ? q.eq('area_id', consulta.areaId) : q.is('area_id', null)
  q = consulta.parvadaId ? q.eq('parvada_id', consulta.parvadaId) : q.is('parvada_id', null)
  let temporizador: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<null>((resolver) => {
    temporizador = setTimeout(() => resolver(null), tiempoLimiteMs)
  })
  try {
    const respuesta = await Promise.race([
      q.order('fecha', { ascending: false }).order('capturado_en', { ascending: false }).limit(1),
      limite,
    ])
    if (!respuesta || respuesta.error) return null
    const fila = (respuesta.data as { fecha?: unknown; datos?: unknown; capturado_en?: unknown }[] | null)?.[0]
    if (!fila || typeof fila.fecha !== 'string' || typeof fila.datos !== 'object' || fila.datos === null) return null
    return {
      fecha: fila.fecha.slice(0, 10),
      capturadoEn: typeof fila.capturado_en === 'string' ? fila.capturado_en : '',
      datos: fila.datos as Record<string, unknown>,
    }
  } finally {
    clearTimeout(temporizador)
  }
}

/**
 * Datos de la captura anterior de la misma rutina y la misma área o parvada, o nulo si no hay.
 * Funciona sin señal (con lo guardado en el celular).
 */
export async function capturaAnterior(
  consulta: ConsultaAnterior,
  opciones: OpcionesAnterior = {},
): Promise<Record<string, unknown> | null> {
  const base = opciones.base ?? baseLocal
  const cliente = opciones.cliente === undefined ? supabase : opciones.cliente
  const enLinea = opciones.enLinea ?? (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

  // El código de la rutina: de la plantilla guardada o de alguna captura local con esa plantilla.
  let codigo = consulta.plantillaCodigo || null
  if (!codigo) {
    const plantilla = await base.plantillas.get(consulta.plantillaId).catch(() => undefined)
    const deCaptura = plantilla ? undefined : await base.capturas.filter((c) => c.plantillaId === consulta.plantillaId).first()
    codigo = plantilla?.codigo ?? deCaptura?.plantillaCodigo ?? null
  }

  const coincide = (c: CapturaLocal) =>
    (codigo ? c.plantillaCodigo === codigo : c.plantillaId === consulta.plantillaId) &&
    (c.areaId ?? null) === consulta.areaId &&
    (c.parvadaId ?? null) === consulta.parvadaId &&
    c.fecha < consulta.fecha &&
    c.estado !== 'borrador'
  const locales = codigo
    ? await base.capturas.where('plantillaCodigo').equals(codigo).filter(coincide).toArray()
    : await base.capturas.filter(coincide).toArray()
  let mejor: Candidata | null = null
  for (const c of locales) mejor = masReciente(mejor, c)

  const claves = [...new Set([codigo, consulta.plantillaId].filter((c): c is string => Boolean(c)))].map((rutina) =>
    claveAnterior(rutina, consulta.areaId, consulta.parvadaId),
  )
  for (const guardada of await base.anteriores.bulkGet(claves)) {
    if (guardada && guardada.fecha < consulta.fecha) mejor = masReciente(mejor, guardada)
  }

  if (cliente && enLinea) {
    try {
      const guardadas = codigo ? await base.plantillas.where('codigo').equals(codigo).primaryKeys() : []
      const versiones = [...new Set([consulta.plantillaId, ...guardadas])]
      const remota = await delServidor(cliente, consulta, versiones, opciones.tiempoLimiteMs ?? 8_000)
      if (remota) {
        mejor = masReciente(mejor, remota)
        // Se guarda para la próxima vez sin señal.
        for (const clave of claves) await guardarSiEsMasReciente(base, clave, remota)
      }
    } catch {
      // Sin señal real o la tabla aún no existe: se queda lo del celular.
    }
  }
  return mejor ? mejor.datos : null
}
