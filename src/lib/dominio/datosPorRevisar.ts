import { plural } from '../../components/trenteraConteo'
import type { RolApp } from '../supabase/roles'
import { fechaLarga } from './fechas'

/**
 * Datos por revisar (RF-CEN-07): números que se repiten o que no cuadran en los últimos 14 días. Las reglas viven en la
 * vista `v_datos_por_revisar` (0049); aquí, cómo se juntan y cómo se dicen, igual en Centros y en Mando. No son alertas,
 * no detienen una captura y nunca dicen quién capturó.
 */

export type ReglaRevision = 'repite' | 'vacia' | 'incompleta' | 'km'
type TipoRevision = 'repite' | 'aves' | 'alimento' | 'incompleta' | 'atras' | 'salto' | 'sin_regreso' | 'cero'

/** Una fila de `v_datos_por_revisar`. */
export interface DatoPorRevisar {
  /** No cambia mientras los números sean los mismos. */
  clave: string
  regla: ReglaRevision
  tipo: TipoRevision
  centro_id: string
  /** La parvada, el área o el vehículo, por su nombre. */
  lugar: string | null
  captura_id: string
  desde: string
  hasta: string
  cuantas: number
  km_antes: number | null
  km_despues: number | null
  /** Por qué está bien. Nulo: nadie lo ha aclarado. */
  motivo: string | null
  revisado_por: string | null
  revisado_en: string | null
}

/** `puedo_revisar_datos` de 0049. La copia del celular la comparten varias personas: la pantalla también filtra. */
const REVISAN: Record<ReglaRevision, readonly RolApp[]> = {
  repite: ['responsable_centro', 'mvz', 'direccion'],
  vacia: ['responsable_centro', 'mvz', 'direccion'],
  incompleta: ['responsable_centro', 'mvz', 'direccion'],
  km: ['responsable_centro', 'logistica', 'direccion'],
}
export const ROLES_REVISAN_DATOS: readonly RolApp[] = [...new Set(Object.values(REVISAN).flat())]
export const puedeRevisar = (d: Pick<DatoPorRevisar, 'regla'>, roles: readonly RolApp[]): boolean => REVISAN[d.regla].some((r) => roles.includes(r))

/** Los que se ven en un renglón y se aclaran juntos: son de la misma regla y del mismo centro. */
export type GrupoPorRevisar = [DatoPorRevisar, ...DatoPorRevisar[]]

/** Las claves que caben en una fila de `datos_revisados`. */
const MAXIMO_CLAVES = 40

/** Un renglón por hallazgo, del más nuevo al más viejo; las bitácoras vacías o incompletas del mismo lugar van juntas. */
export function agruparPorRevisar(datos: readonly DatoPorRevisar[]): GrupoPorRevisar[] {
  const grupos = new Map<string, GrupoPorRevisar>()
  for (const d of [...datos].sort((a, b) => b.hasta.localeCompare(a.hasta) || a.clave.localeCompare(b.clave))) {
    const junta = d.regla === 'vacia' || d.regla === 'incompleta'
    const clave = junta ? [d.centro_id, d.tipo, d.lugar, d.motivo].join('|') : d.clave
    const grupo = grupos.get(clave)
    if (grupo && grupo.length < MAXIMO_CLAVES) grupo.push(d)
    else grupos.set(grupo ? `${clave}|${d.clave}` : clave, [d])
  }
  return [...grupos.values()]
}

const numero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 })
const km = (n: number | null) => numero.format(n ?? 0)
/** «11 de marzo» */
export const diaYMes = (fecha: string): string => fechaLarga(fecha).split(' ').slice(1).join(' ')

function rango(desde: string, hasta: string): string {
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7)
  return `Del ${mismoMes ? Number(desde.slice(8, 10)) : diaYMes(desde)} al ${diaYMes(hasta)}`
}

/** El título y el detalle de un renglón. */
export function describirPorRevisar(grupo: GrupoPorRevisar): { titulo: string; detalle: string } {
  const [d] = grupo
  const lugar = d.lugar ?? (d.regla === 'km' ? 'Un vehículo' : 'Una parvada')
  const dias = new Set(grupo.map((x) => x.hasta)).size
  const cuando = dias > 1 ? `En ${dias} días.` : `${diaYMes(d.hasta)}.`
  switch (d.tipo) {
    case 'repite':
      return { titulo: `${lugar}: los mismos números ${plural(d.cuantas, 'día', 'días')}`, detalle: `${rango(d.desde, d.hasta)}. Si nada cambió, está bien.` }
    case 'aves':
      return { titulo: `${lugar}: bitácora con 0 aves`, detalle: `${cuando} Si ya no hay aves, cierra la parvada.` }
    case 'alimento':
      return { titulo: `${lugar}: sin alimento anotado`, detalle: cuando }
    case 'incompleta':
      return { titulo: `${lugar}: faltan datos`, detalle: cuando }
    case 'atras':
      return { titulo: `${lugar}: el kilometraje va para atrás`, detalle: `${cuando} Iba en ${km(d.km_antes)} y el siguiente viaje empezó en ${km(d.km_despues)}.` }
    case 'salto':
      return {
        titulo: `${lugar}: ${km((d.km_despues ?? 0) - (d.km_antes ?? 0))} km de un jalón`,
        detalle: `${cuando} De ${km(d.km_antes)} a ${km(d.km_despues)}. Puede sobrar un número o faltar un viaje.`,
      }
    case 'sin_regreso':
      return { titulo: `${lugar}: falta el kilometraje de regreso`, detalle: `Viaje del ${diaYMes(d.hasta)}.` }
    case 'cero':
      return { titulo: `${lugar}: viaje de 0 km`, detalle: cuando }
  }
}
