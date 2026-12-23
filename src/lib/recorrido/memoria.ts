import type { SupabaseClient } from '@supabase/supabase-js'

/** Lo visto se guarda en el celular por persona: en un celular compartido, cada quien ve su recorrido. */
export const PREFIJO_RECORRIDO = 'murlotapp.recorrido.'

const TABLA = 'recorridos_vistos'
const VERSION_MAXIMA = 999
/** La tabla no existe: PGRST205 lo dice Supabase; 42P01, PostgreSQL (así contesta la base de demostración). */
const CODIGOS_SIN_TABLA = ['PGRST205', '42P01']

export interface PasoEnCurso {
  clave: string
  version: number
  paso: number
}

export interface MemoriaRecorrido {
  /** Clave del recorrido → versión vista (terminado o saltado). */
  vistos: Record<string, number>
  /** Claves vistas que la cuenta todavía no tiene. */
  porSubir: string[]
  enCurso: PasoEnCurso | null
}

const memoriaVacia = (): MemoriaRecorrido => ({ vistos: {}, porSubir: [], enCurso: null })

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor)

const esEntero = (valor: unknown, minimo: number, maximo = Number.MAX_SAFE_INTEGER): valor is number =>
  typeof valor === 'number' && Number.isInteger(valor) && valor >= minimo && valor <= maximo

const esVersion = (valor: unknown): valor is number => esEntero(valor, 1, VERSION_MAXIMA)

function leerPaso(valor: unknown): PasoEnCurso | null {
  if (!esObjeto(valor)) return null
  const { clave, version, paso } = valor
  return typeof clave === 'string' && esEntero(version, 1) && esEntero(paso, 0) ? { clave, version, paso } : null
}

/** Nunca lanza: si no hay nada, está dañado o el almacenamiento está bloqueado, responde vacío. */
export function leerMemoria(uid: string): MemoriaRecorrido {
  try {
    const guardado: unknown = JSON.parse(globalThis.localStorage.getItem(PREFIJO_RECORRIDO + uid) ?? 'null')
    if (!esObjeto(guardado)) return memoriaVacia()
    const { vistos, porSubir, enCurso } = guardado
    if (!esObjeto(vistos) || !Object.values(vistos).every(esVersion)) return memoriaVacia()
    if (!Array.isArray(porSubir) || !porSubir.every((clave) => typeof clave === 'string')) return memoriaVacia()
    return { vistos: vistos as Record<string, number>, porSubir, enCurso: leerPaso(enCurso) }
  } catch {
    return memoriaVacia()
  }
}

function guardar(uid: string, memoria: MemoriaRecorrido): MemoriaRecorrido {
  try {
    globalThis.localStorage.setItem(PREFIJO_RECORRIDO + uid, JSON.stringify(memoria))
  } catch {
    // Almacenamiento bloqueado o lleno: el recorrido sigue, solo que no se recuerda.
  }
  return memoria
}

export function yaVisto(memoria: MemoriaRecorrido, clave: string, version: number): boolean {
  return (memoria.vistos[clave] ?? 0) >= version
}

export function guardarPaso(uid: string, clave: string, version: number, paso: number): MemoriaRecorrido {
  return guardar(uid, { ...leerMemoria(uid), enCurso: { clave, version, paso } })
}

export function soltarPaso(uid: string): MemoriaRecorrido {
  return guardar(uid, { ...leerMemoria(uid), enCurso: null })
}

export function marcarVisto(uid: string, clave: string, version: number): MemoriaRecorrido {
  const { vistos, porSubir, enCurso } = leerMemoria(uid)
  return guardar(uid, {
    vistos: { ...vistos, [clave]: Math.max(vistos[clave] ?? 0, version) },
    porSubir: porSubir.includes(clave) ? porSubir : [...porSubir, clave],
    enCurso: enCurso?.clave === clave ? null : enCurso,
  })
}

/**
 * Trae lo visto en otros celulares y sube lo que la cuenta no tiene. Nunca lanza. `true` si la base contestó.
 *
 * Primero lee y sube solo lo que falta o es más nuevo: un celular que estuvo sin señal no baja la versión
 * que ya guardó otro. Después de cada espera vuelve a leer el celular, para no pisar un paso recién guardado.
 */
export async function sincronizarRecorridos(cliente: SupabaseClient, uid: string): Promise<boolean> {
  try {
    const { data, error } = await cliente.from(TABLA).select('recorrido, version').eq('persona_id', uid)
    if (error) return CODIGOS_SIN_TABLA.includes(error.code)

    const enCuenta = new Map<string, number>()
    for (const { recorrido, version } of (data ?? []) as { recorrido: unknown; version: unknown }[]) {
      if (typeof recorrido === 'string' && esVersion(version)) enCuenta.set(recorrido, version)
    }

    const local = leerMemoria(uid)
    const vistos = { ...local.vistos }
    for (const [clave, version] of enCuenta) vistos[clave] = Math.max(vistos[clave] ?? 0, version)
    const porSubir = local.porSubir.filter((clave) => (vistos[clave] ?? 0) > (enCuenta.get(clave) ?? 0))
    guardar(uid, { ...local, vistos, porSubir })
    if (porSubir.length === 0) return true

    const filas = porSubir.map((recorrido) => ({ persona_id: uid, recorrido, version: vistos[recorrido] }))
    const subida = await cliente.from(TABLA).upsert(filas, { onConflict: 'persona_id,recorrido' })
    if (!subida.error) {
      const subidas = new Map(filas.map((fila) => [fila.recorrido, fila.version]))
      const actual = leerMemoria(uid)
      // Si mientras subía se vio una versión más nueva, esa sigue pendiente.
      guardar(uid, {
        ...actual,
        porSubir: actual.porSubir.filter((clave) => (actual.vistos[clave] ?? 0) > (subidas.get(clave) ?? 0)),
      })
    }
    return true
  } catch {
    return false
  }
}
