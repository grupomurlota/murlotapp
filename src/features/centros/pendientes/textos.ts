import { plural } from '../../../components/trenteraConteo'

/** «7 días». El mismo día en que se anotó, «Hoy»; si ya se cerró, «0 días». */
export function diasEnPalabras(dias: number, cerrado: boolean): string {
  return dias === 0 && !cerrado ? 'Hoy' : plural(dias, 'día', 'días')
}
