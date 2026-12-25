/**
 * Tareas del día (RF-CEN-02): qué rutinas tocan hoy en un centro.
 *
 * `generarTareasDelDia` es una función pura y determinista: da lo mismo en el celular sin señal que
 * en el servidor. El id de cada tarea es un UUID v5 (RFC 9562) calculado aquí mismo, así el celular
 * y el servidor coinciden sin hablar y reenviar nunca duplica (`on conflict (id) do nothing`).
 */
import { fechaHoyMexico } from '../supabase/tipos'
import { modulosDePlantilla } from './catalogo.ts'
import type { Plantilla, TipoModulo } from './tipos.ts'

// «Hoy» es siempre la fecha de la Ciudad de México (docs/TECNICO-PILOTO.md §3). Se reutiliza la de lib/supabase.
export { fechaHoyMexico }

/* ------------------------------------------------------------------------------------------
 * SHA-1 y UUID v5 (sin dependencias, síncronos)
 * ---------------------------------------------------------------------------------------- */

/**
 * SHA-1 (FIPS 180-4) síncrono sobre bytes. Solo se usa para UUID v5, que lo exige el estándar;
 * no es para seguridad. (`crypto.subtle` es asíncrono y no existe fuera de HTTPS.)
 */
export function sha1(datos: Uint8Array): Uint8Array {
  const largoBits = datos.length * 8
  // Mensaje + 0x80 + ceros + 8 bytes de largo, múltiplo de 64 bytes.
  const largoTotal = (((datos.length + 9 + 63) >> 6) << 6) >>> 0
  const m = new Uint8Array(largoTotal)
  m.set(datos)
  m[datos.length] = 0x80
  const vista = new DataView(m.buffer)
  vista.setUint32(largoTotal - 8, Math.floor(largoBits / 0x100000000), false)
  vista.setUint32(largoTotal - 4, largoBits >>> 0, false)

  let h0 = 0x67452301
  let h1 = 0xefcdab89
  let h2 = 0x98badcfe
  let h3 = 0x10325476
  let h4 = 0xc3d2e1f0
  const w = new Uint32Array(80)

  for (let bloque = 0; bloque < largoTotal; bloque += 64) {
    for (let i = 0; i < 16; i++) w[i] = vista.getUint32(bloque + i * 4, false)
    for (let i = 16; i < 80; i++) {
      const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]
      w[i] = (x << 1) | (x >>> 31)
    }
    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    for (let i = 0; i < 80; i++) {
      let f: number
      let k: number
      if (i < 20) {
        f = (b & c) | (~b & d)
        k = 0x5a827999
      } else if (i < 40) {
        f = b ^ c ^ d
        k = 0x6ed9eba1
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d)
        k = 0x8f1bbcdc
      } else {
        f = b ^ c ^ d
        k = 0xca62c1d6
      }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0
      e = d
      d = c
      c = ((b << 30) | (b >>> 2)) >>> 0
      b = a
      a = temp
    }
    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
  }

  const salida = new Uint8Array(20)
  const vs = new DataView(salida.buffer)
  ;[h0, h1, h2, h3, h4].forEach((h, i) => vs.setUint32(i * 4, h, false))
  return salida
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function uuidABytes(uuid: string): Uint8Array {
  if (!RE_UUID.test(uuid)) throw new Error(`El espacio de nombres no es un UUID válido: «${uuid}».`)
  const hex = uuid.replaceAll('-', '')
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

function bytesAUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/** Espacio de nombres DNS del RFC 4122/9562 (para los vectores de prueba y para derivar el nuestro). */
export const NAMESPACE_DNS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8'

/**
 * UUID v5 (RFC 4122 §4.3 / RFC 9562 §5.5): SHA-1 de (espacio de nombres + nombre en UTF-8),
 * primeros 16 bytes, versión 5 y variante RFC. Igual que `uuid_generate_v5()` de PostgreSQL
 * (extensión uuid-ossp) y `uuid.uuid5()` de Python.
 */
export function uuidV5(nombre: string, namespace: string): string {
  const ns = uuidABytes(namespace)
  const texto = new TextEncoder().encode(nombre)
  const datos = new Uint8Array(ns.length + texto.length)
  datos.set(ns)
  datos.set(texto, ns.length)
  const hash = sha1(datos).slice(0, 16)
  hash[6] = (hash[6] & 0x0f) | 0x50
  hash[8] = (hash[8] & 0x3f) | 0x80
  return bytesAUuid(hash)
}

/**
 * Espacio de nombres de los ids de `tareas_rutina`. NUNCA se cambia: si cambiara, el celular y el
 * servidor dejarían de coincidir y las tareas se duplicarían.
 *
 * Se obtuvo como `uuidV5('tareas-rutina.murlotapp.grupomurlota.com', NAMESPACE_DNS)` (hay una prueba
 * que lo comprueba). En SQL: `uuid_generate_v5(uuid_ns_dns(), 'tareas-rutina.murlotapp.grupomurlota.com')`.
 */
export const NAMESPACE_TAREAS = '0d2a680f-956d-5c6e-b690-e16a039765ae'

/**
 * Id determinista de una tarea: UUID v5 en `NAMESPACE_TAREAS` del texto
 * `«id del centro»|«código de plantilla»|«AAAA-MM-DD»|«id del área o parvada, o vacío»`.
 * Usa el código (no la versión) para que una versión nueva de la plantilla no duplique la tarea del día.
 */
export function idTarea(centroId: string, codigoPlantilla: string, fecha: string, areaOParvadaId?: string | null): string {
  return uuidV5(`${centroId}|${codigoPlantilla}|${fecha}|${areaOParvadaId ?? ''}`, NAMESPACE_TAREAS)
}

/** Las bitácoras diarias de una parvada: una u otra, según el módulo en que está. Las dos restan las mismas muertes. */
const BITACORAS_DE_PARVADA = ['R-01', 'R-02']

/**
 * Id de la otra bitácora diaria de esa parvada y día; nulo si la rutina no es una de ellas. El módulo de un día
 * pasado se calcula con el corral de hoy: si la parvada se movió, la que se hizo entonces es la otra y cubre ese día.
 */
export function idOtraBitacora(centroId: string, codigo: string, fecha: string, parvadaId: string | null | undefined): string | null {
  if (!parvadaId || !BITACORAS_DE_PARVADA.includes(codigo)) return null
  return idTarea(centroId, BITACORAS_DE_PARVADA.find((c) => c !== codigo)!, fecha, parvadaId)
}

/* ------------------------------------------------------------------------------------------
 * Generación de tareas del día
 * ---------------------------------------------------------------------------------------- */

/** Lo mínimo de una plantilla para decidir sus tareas. Sirve con `Plantilla` o con la fila de la base. */
export type PlantillaParaTareas = Pick<Plantilla, 'codigo' | 'vigente' | 'centros' | 'frecuencia' | 'por' | 'modulo'> & {
  /** Primer día (`AAAA-MM-DD`) en que se espera la rutina. Vacío o ausente = siempre. */
  esperada_desde?: string | null
}

/** Filas tal como vienen de Supabase o de la caché del celular (snake_case, ver lib/supabase/tipos). */
export interface ModuloParaTareas {
  id: string
  tipo: TipoModulo | string
  activo: boolean
  centro_id?: string
}

export interface AreaParaTareas {
  id: string
  modulo_id: string | null
  activa: boolean
  centro_id?: string
  archivado_en?: string | null
}

export interface ParvadaParaTareas {
  id: string
  area_id: string | null
  activa: boolean
  etapa?: string
  centro_id?: string
  archivado_en?: string | null
  /** `AAAA-MM-DD` desde el que está en la app. Vacía o ausente = siempre (parvadas de antes de la columna). */
  fecha_alta?: string | null
  /** `AAAA-MM-DD` en que se cerró. */
  cerrada_en?: string | null
  /** Parvada de la que se separó. */
  origen_parvada_id?: string | null
  /** Momento en que se registró, ISO. */
  creado_en?: string | null
}

export interface PlanSemanalParaTareas {
  dia_semana: number
  actividad: string
  centro_id?: string
}

export interface EntradaTareasDelDia<P extends PlantillaParaTareas> {
  centro: { id: string; codigo: string }
  /** `AAAA-MM-DD` (fecha de la Ciudad de México; ver `fechaHoyMexico`). */
  fecha: string
  plantillas: readonly P[]
  planSemanal: readonly PlanSemanalParaTareas[]
  areas: readonly AreaParaTareas[]
  parvadas: readonly ParvadaParaTareas[]
  modulos: readonly ModuloParaTareas[]
}

export interface TareaDelDia<P extends PlantillaParaTareas = Plantilla> {
  /** UUID v5 (ver `idTarea`). */
  id: string
  plantilla: P
  fecha: string
  areaId?: string
  parvadaId?: string
  /** `HH:MM` si la frecuencia de la plantilla trae una hora en `momento`. */
  horaSugerida?: string
  /** Actividad principal del día según el plan semanal del centro (R-20). */
  actividadDelDia?: string
}

/**
 * Módulo de una parvada: el de su área; si no tiene área (o el área no tiene módulo), por su etapa.
 * SUPUESTO: reproductora → reproductora; postura → ponedora; el resto (iniciación a prepostura) → crecedora.
 */
function moduloDeParvada(
  parvada: ParvadaParaTareas,
  areasPorId: Map<string, AreaParaTareas>,
  modulosPorId: Map<string, ModuloParaTareas>,
): string | null {
  const area = parvada.area_id ? areasPorId.get(parvada.area_id) : undefined
  const modulo = area?.modulo_id ? modulosPorId.get(area.modulo_id) : undefined
  if (modulo) return modulo.tipo
  switch (parvada.etapa) {
    case 'reproductora':
      return 'reproductora'
    case 'postura':
      return 'ponedora'
    case undefined:
      return null
    default:
      return 'crecedora'
  }
}

/**
 * ¿Se esperan rutinas de la parvada ese día? Entre su alta y su cierre, aunque hoy ya esté cerrada:
 * así un día pasado no cambia al darla de alta, separarla o cerrarla.
 * - Sin las fechas nuevas: si está activa, siempre; si no, nunca.
 * - SUPUESTO: el día del cierre ya no se espera rutina; el día de la separación sí, para la nueva.
 */
export function parvadaEspera(p: ParvadaParaTareas, fecha: string): boolean {
  if (p.archivado_en) return false
  if (p.fecha_alta && fecha < p.fecha_alta) return false
  // Una separación anotada con fecha de días atrás no abre faltantes: esos días los cubrió la original.
  if (p.origen_parvada_id && p.creado_en && fecha < fechaHoyMexico(new Date(p.creado_en))) return false
  return p.activa || (!!p.cerrada_en && fecha < p.cerrada_en)
}

const RE_HORA = /^([01]?\d|2[0-3]):[0-5]\d$/
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/

/** 0 = domingo … 6 = sábado de una fecha `AAAA-MM-DD` (en UTC, para que la zona del celular no la mueva). */
function diaDeLaSemana(fecha: string): number {
  const m = RE_FECHA.exec(fecha ?? '')
  if (!m) throw new Error(`Fecha no válida (AAAA-MM-DD): «${fecha}».`)
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
}

function horaDe(momento: string | undefined): string | undefined {
  const m = momento?.trim()
  if (!m || !RE_HORA.test(m)) return undefined
  return m.padStart(5, '0')
}

/**
 * Rutinas que tocan en un centro en una fecha:
 * - Solo plantillas vigentes, cuyo `centros` incluye el código del centro y cuyo módulo está activo
 *   en el centro (las de módulo general, como `centro` o `bodega`, aplican siempre).
 * - Una plantilla con `esperada_desde` no genera tareas antes de ese día: una rutina nueva no deja
 *   faltantes en días en que todavía no existía.
 * - `diaria`: una por parvada del módulo que se espera ese día (por = parvada; ver `parvadaEspera`),
 *   una por área activa del módulo (por = area) o una por centro (por = centro).
 * - `semanal`: igual, pero solo en los días de `frecuencia.dias` (0 = domingo).
 * - `por_evento`, `calendario` y `trimestral`: no generan tarea aquí (calendario: bloque 3).
 * Orden: por código de plantilla y luego en el orden de áreas o parvadas recibido.
 */
export function generarTareasDelDia<P extends PlantillaParaTareas>(entrada: EntradaTareasDelDia<P>): TareaDelDia<P>[] {
  const { centro, fecha } = entrada
  const dia = diaDeLaSemana(fecha)
  const delCentro = <T extends { centro_id?: string }>(x: T) => x.centro_id === undefined || x.centro_id === centro.id

  const modulos = entrada.modulos.filter(delCentro)
  const modulosActivos = new Set(modulos.filter((m) => m.activo).map((m) => m.tipo))
  const modulosPorId = new Map(modulos.map((m) => [m.id, m]))
  const areas = entrada.areas.filter((a) => delCentro(a) && a.activa && !a.archivado_en)
  const areasPorId = new Map(entrada.areas.filter(delCentro).map((a) => [a.id, a]))
  const parvadas = entrada.parvadas.filter((p) => delCentro(p) && parvadaEspera(p, fecha))
  const actividadDelDia = entrada.planSemanal.find((p) => delCentro(p) && p.dia_semana === dia)?.actividad?.trim() || undefined

  const plantillas = [...entrada.plantillas]
    .filter((p) => p.vigente && (p.centros as readonly string[]).includes(centro.codigo))
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }))

  const tareas: TareaDelDia<P>[] = []
  for (const plantilla of plantillas) {
    if (plantilla.esperada_desde && fecha < plantilla.esperada_desde) continue
    const { tipo, dias } = plantilla.frecuencia
    if (tipo === 'semanal') {
      if (!dias?.includes(dia)) continue
    } else if (tipo !== 'diaria') {
      continue
    }

    const requeridos = modulosDePlantilla(plantilla)
    if (requeridos.length > 0 && !requeridos.some((m) => modulosActivos.has(m))) continue
    const delModulo = (tipoModulo: string | null | undefined) =>
      requeridos.length === 0 || (tipoModulo != null && (requeridos as string[]).includes(tipoModulo) && modulosActivos.has(tipoModulo))

    const base = {
      plantilla,
      fecha,
      ...(horaDe(plantilla.frecuencia.momento) ? { horaSugerida: horaDe(plantilla.frecuencia.momento) } : {}),
      ...(actividadDelDia ? { actividadDelDia } : {}),
    }

    if (plantilla.por === 'parvada') {
      for (const parvada of parvadas) {
        if (!delModulo(moduloDeParvada(parvada, areasPorId, modulosPorId))) continue
        tareas.push({ id: idTarea(centro.id, plantilla.codigo, fecha, parvada.id), parvadaId: parvada.id, ...base })
      }
    } else if (plantilla.por === 'area') {
      for (const area of areas) {
        const tipoModulo = area.modulo_id ? modulosPorId.get(area.modulo_id)?.tipo : null
        if (!delModulo(tipoModulo)) continue
        tareas.push({ id: idTarea(centro.id, plantilla.codigo, fecha, area.id), areaId: area.id, ...base })
      }
    } else {
      tareas.push({ id: idTarea(centro.id, plantilla.codigo, fecha), ...base })
    }
  }
  return tareas
}
