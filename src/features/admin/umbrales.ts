import { NOMBRE_INDICADOR, UNIDAD_INDICADOR } from '../mando/formatoAlertas'
import type { Indicador, Umbral } from '../mando/useDatosMando'

/** Lo que la persona escribió en un límite, tal cual. */
export interface Edicion {
  valor: string
  confirmado: boolean
}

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
export const escritoDe = (u: Umbral, edicion?: Edicion): Edicion => edicion ?? { valor: String(u.valor), confirmado: !u.por_definir }

/** Compara números, no letras: «0,3» y «0.3» son lo mismo. */
export function estaCambiado(u: Umbral, edicion?: Edicion): boolean {
  return edicion !== undefined && (leerNumero(edicion.valor) !== u.valor || edicion.confirmado === u.por_definir)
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
 * Lo que hay que corregir en un renglón antes de guardar: [umbral, mensaje]. Solo se revisan los renglones
 * con cambios: uno que ya estaba mal en la base no impide guardar los demás.
 * SUPUESTO: aviso y crítica no pueden ser iguales; el aviso nunca llegaría a verse.
 */
export function revisarGrupo(g: GrupoUmbral, ediciones: ReadonlyMap<string, Edicion>): [string, string][] {
  if (!g.limites.some((u) => estaCambiado(u, ediciones.get(u.id)))) return []
  const porcentaje = UNIDAD_INDICADOR[g.indicador] === '%'
  const numero = (u: Umbral) => leerNumero(escritoDe(u, ediciones.get(u.id)).valor)
  const malos = g.limites.filter((u) => {
    const n = numero(u)
    return n === null || n < 0 || (porcentaje && n > 100)
  })
  if (malos.length > 0) {
    const mensaje = porcentaje ? 'escribe un porcentaje entre 0 y 100.' : 'escribe un número mayor o igual a 0.'
    return malos.map((u) => [u.id, `${NOMBRE_SEVERIDAD[u.severidad]}: ${mensaje}`])
  }
  if (!g.aviso || !g.critica) return []
  const sube = ALERTA_AL_SUBIR.includes(g.indicador)
  const aviso = numero(g.aviso)!
  const critica = numero(g.critica)!
  if (sube ? critica > aviso : critica < aviso) return []
  // El mensaje va en el que se cambió; si fueron los dos, en la crítica.
  const donde = estaCambiado(g.critica, ediciones.get(g.critica.id)) ? g.critica : g.aviso
  return [[donde.id, `La crítica debe ser ${sube ? 'mayor' : 'menor'} que el aviso.`]]
}
