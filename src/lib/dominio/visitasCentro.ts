import { plural } from '../../components/trenteraConteo'
import { fechaHoyMexico } from '../supabase/tipos'
import { diasEntreFechas } from './fechas'

/** Visitas al centro (RF-CEN-19): quién entró, de dónde viene y si se desinfectó. Dice el dato, sin juzgarlo. */

export type OtraGranja = 'si' | 'no' | 'no_sabe'

/** Una fila de `v_visitas_centro` (0049). El nombre es de una persona: no va a avisos, direcciones ni mensajes de error. */
export interface VisitaCentro {
  id: string
  centro_id: string
  nombre: string
  viene_de: string
  otra_granja: OtraGranja
  ultima_granja: string | null
  ultima_granja_el: string | null
  desinfeccion: boolean
  entro_en: string
  salio_en: string | null
}

/** Las de estos días se ven en la lista y se guardan en el celular. */
export const DIAS_VISITAS = 30

/** El día de México en que entró. */
export const diaDeVisita = (v: Pick<VisitaCentro, 'entro_en'>): string => fechaHoyMexico(new Date(v.entro_en))

/** Días de la otra granja a la entrada. Nulo si no estuvo o no sabe. */
export const diasDesdeOtraGranja = (v: Pick<VisitaCentro, 'entro_en' | 'ultima_granja_el'>): number | null =>
  v.ultima_granja_el ? Math.max(0, diasEntreFechas(v.ultima_granja_el, diaDeVisita(v))) : null

/** «hoy», «ayer», «hace 2 días» */
export const haceDias = (dias: number): string => (dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`)

/** Si estuvo en otra granja y cuándo. De una visita de otro día, contado desde que entró. */
export function textoOtraGranja(v: VisitaCentro, hoy: string): string {
  if (v.otra_granja === 'no') return 'No estuvo en otra granja'
  const dias = diasDesdeOtraGranja(v)
  if (dias === null) return 'No sabe si estuvo en otra granja'
  const cuando = diaDeVisita(v) === hoy ? haceDias(dias) : dias === 0 ? 'el mismo día' : `${plural(dias, 'día', 'días')} antes`
  return `Estuvo en otra granja ${cuando}${v.ultima_granja ? ` (${v.ultima_granja})` : ''}`
}

/** Solo si el MVZ ya definió cuántos días y pasaron menos. Informa; no impide nada. */
export function avisoDiasOtraGranja(dias: number | null, pide: number | null): string | null {
  if (dias === null || pide === null || dias >= pide) return null
  return `El MVZ pide ${plural(pide, 'día', 'días')} desde la otra granja y ${dias === 1 ? 'va' : 'van'} ${dias}. Háblale antes de que pase con las aves.`
}
