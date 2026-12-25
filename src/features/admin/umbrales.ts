import { NOMBRE_INDICADOR, UNIDAD_INDICADOR } from '../mando/formatoAlertas'
import type { Indicador, Umbral } from '../mando/useDatosMando'

/** Lo que la persona escribió en un límite, tal cual. */
export interface Edicion {
  valor: string
  confirmado: boolean
  /** Sin alerta aquí: lo demás del límite no se usa ni se guarda. */
  apagado: boolean
  minimoAves: string
}

/** Lo que se manda guardar de un límite: solo lo que cambió. */
export type CambioUmbral = Partial<Pick<Umbral, 'valor' | 'por_definir' | 'apagado' | 'minimo_aves'>>

type Severidad = Umbral['severidad']

/** Los dos límites (aviso y crítica) del mismo indicador, etapa y centro: un renglón de la tabla. */
export interface GrupoUmbral {
  clave: string
  indicador: Indicador
  /** En palabras («reproductoras»); nula = todas. */
  etapa: string | null
  centro_id: string | null
  aviso?: Umbral
  critica?: Umbral
  /** Los que existen, en el orden en que se ven. */
  limites: Umbral[]
}

const ORDEN: Indicador[] = ['mortalidad_diaria', 'postura_minima', 'caida_postura', 'nacimiento_minimo', 'dias_alimento_minimo', 'falta_captura']

const ETAPAS: Record<string, string> = {
  iniciacion: 'iniciación',
  crecimiento: 'crecimiento',
  desarrollo: 'desarrollo',
  prepostura: 'prepostura',
  postura: 'postura',
  reproductora: 'reproductoras',
}

/** Indicadores que alertan cuando el dato sube. Los demás alertan cuando baja. */
const ALERTA_AL_SUBIR: readonly Indicador[] = ['mortalidad_diaria', 'caida_postura', 'falta_captura']

export const NOMBRE_SEVERIDAD: Record<Severidad, string> = { aviso: 'Aviso', critica: 'Crítica' }

export function agruparUmbrales(umbrales: readonly Umbral[]): GrupoUmbral[] {
  const grupos = new Map<string, GrupoUmbral>()
  for (const u of umbrales) {
    const clave = `${u.indicador}|${u.etapa ?? ''}|${u.centro_id ?? ''}`
    const g = grupos.get(clave) ?? {
      clave,
      indicador: u.indicador,
      etapa: u.etapa && (ETAPAS[u.etapa] ?? u.etapa),
      centro_id: u.centro_id,
      limites: [],
    }
    g[u.severidad] = u
    g.limites = [g.aviso, g.critica].filter((x) => x !== undefined)
    grupos.set(clave, g)
  }
  // Primero el de toda la red y después los de una etapa o un centro.
  const particular = (g: GrupoUmbral) => Number(g.etapa !== null) + 2 * Number(g.centro_id !== null)
  return [...grupos.values()]
    .filter((g) => ORDEN.includes(g.indicador))
    .sort((a, b) => ORDEN.indexOf(a.indicador) - ORDEN.indexOf(b.indicador) || particular(a) - particular(b))
}

/** El número escrito, con punto o con coma decimal; nulo si no es un número. */
export function leerNumero(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  const n = Number(limpio)
  return limpio !== '' && Number.isFinite(n) ? n : null
}

/** Lo que se ve en el renglón: lo escrito o, si no se ha tocado, lo de la base. */
export const escritoDe = (u: Umbral, edicion?: Edicion): Edicion =>
  edicion ?? { valor: String(u.valor), confirmado: !u.por_definir, apagado: u.apagado ?? false, minimoAves: String(u.minimo_aves ?? 0) }

/**
 * Lo que cambió, ya con números («0,3» y «0.3» son lo mismo). En un límite apagado solo cuenta que se
 * apagó. Hay que pasar antes por `revisarGrupo`: aquí un texto que no es número queda como `NaN`.
 */
export function cambioDe(u: Umbral, e: Edicion): CambioUmbral {
  const cambio: CambioUmbral = {}
  if (e.apagado !== (u.apagado ?? false)) cambio.apagado = e.apagado
  if (e.apagado) return cambio
  const valor = leerNumero(e.valor) ?? Number.NaN
  if (valor !== u.valor || e.confirmado === u.por_definir) Object.assign(cambio, { valor, por_definir: !e.confirmado })
  const minimo = leerNumero(e.minimoAves) ?? Number.NaN
  if (minimo !== (u.minimo_aves ?? 0)) cambio.minimo_aves = minimo
  return cambio
}

export function estaCambiado(u: Umbral, edicion?: Edicion): boolean {
  return edicion !== undefined && Object.keys(cambioDe(u, edicion)).length > 0
}

/** Solo la mortalidad pide un mínimo de aves, y solo si la base ya tiene ese dato. */
export const pideMinimoAves = (u: Umbral): boolean => u.indicador === 'mortalidad_diaria' && u.minimo_aves !== undefined

/** Con qué se guarda y se encuentra el error del mínimo de aves de un límite (el del valor usa su id). */
export const claveMinimo = (u: Umbral): string => `${u.id}-aves`

/** Los límites propios de un centro nacen iguales a los de la red y sin confirmar. */
export function nuevosDelCentro(grupo: GrupoUmbral, centroId: string): Omit<Umbral, 'id'>[] {
  return grupo.limites.map((u) => ({
    indicador: u.indicador,
    etapa: u.etapa,
    centro_id: centroId,
    severidad: u.severidad,
    valor: u.valor,
    por_definir: true,
    activo: true,
    ...(u.apagado === undefined ? {} : { apagado: u.apagado }),
    ...(u.minimo_aves === undefined ? {} : { minimo_aves: u.minimo_aves }),
    notas: u.notas,
  }))
}

/** Los dos son el mismo límite para la base, que no deja repetirlo: indicador, etapa, centro y severidad. */
export const mismoLimite = (a: Omit<Umbral, 'id'>, b: Omit<Umbral, 'id'>): boolean =>
  a.indicador === b.indicador && a.etapa === b.etapa && a.centro_id === b.centro_id && a.severidad === b.severidad

/** ¿Ese centro ya tiene un límite propio de lo mismo (indicador y etapa)? */
export function tieneLimitePropio(grupo: GrupoUmbral, centroId: string, umbrales: readonly Umbral[]): boolean {
  const etapa = grupo.limites[0]?.etapa ?? null
  return umbrales.some((u) => u.centro_id === centroId && u.indicador === grupo.indicador && u.etapa === etapa)
}

export function unidadDe(u: Umbral, escrito: string): string {
  const unidad = UNIDAD_INDICADOR[u.indicador]
  return leerNumero(escrito) === 1 ? unidad.replace(/s$/, '') : unidad
}

/** «crítica de mortalidad del día», para distinguir controles repetidos al oírlos. */
export function nombreDelLimite(g: GrupoUmbral, severidad: Severidad, alcance = ''): string {
  return [`${NOMBRE_SEVERIDAD[severidad].toLowerCase()} de ${NOMBRE_INDICADOR[g.indicador].toLowerCase()}`, alcance.toLowerCase()].filter(Boolean).join(', ')
}

/**
 * Lo que hay que corregir en un renglón antes de guardar: [control, mensaje]. El control es el id del
 * umbral (su valor) o `claveMinimo`. Solo se revisan los renglones con cambios: uno que ya estaba mal en
 * la base no impide guardar los demás. Lo apagado no se revisa.
 * SUPUESTO: aviso y crítica no pueden ser iguales; el aviso nunca llegaría a verse.
 */
export function revisarGrupo(g: GrupoUmbral, ediciones: ReadonlyMap<string, Edicion>): [string, string][] {
  if (!g.limites.some((u) => estaCambiado(u, ediciones.get(u.id)))) return []
  const porcentaje = UNIDAD_INDICADOR[g.indicador] === '%'
  const escrito = (u: Umbral) => escritoDe(u, ediciones.get(u.id))
  const numero = (u: Umbral) => leerNumero(escrito(u).valor)
  const encendidos = g.limites.filter((u) => !escrito(u).apagado)
  const fallas = encendidos.flatMap((u): [string, string][] => {
    const n = numero(u)
    const minimo = leerNumero(escrito(u).minimoAves)
    const nombre = NOMBRE_SEVERIDAD[u.severidad]
    const suyas: [string, string][] = []
    if (n === null || n < 0 || (porcentaje && n > 100)) {
      suyas.push([u.id, `${nombre}: ${porcentaje ? 'escribe un porcentaje entre 0 y 100.' : 'escribe un número mayor o igual a 0.'}`])
    }
    if (pideMinimoAves(u) && (minimo === null || minimo < 0 || !Number.isInteger(minimo))) {
      suyas.push([claveMinimo(u), `${nombre}: escribe las aves con un número entero, de 0 en adelante.`])
    }
    return suyas
  })
  if (fallas.length > 0 || encendidos.length < 2) return fallas
  const [aviso, critica] = [g.aviso!, g.critica!]
  const sube = ALERTA_AL_SUBIR.includes(g.indicador)
  if (sube ? numero(critica)! > numero(aviso)! : numero(critica)! < numero(aviso)!) return []
  // El mensaje va en el que se cambió; si fueron los dos, en la crítica.
  const donde = estaCambiado(critica, ediciones.get(critica.id)) ? critica : aviso
  return [[donde.id, `La crítica debe ser ${sube ? 'mayor' : 'menor'} que el aviso.`]]
}
