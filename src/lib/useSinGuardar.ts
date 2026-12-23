import { useEffect } from 'react'
import { retenerActualizacion } from './actualizacion'

/**
 * Mientras `hay` sea verdadero, una versión nueva de la app no recarga la página. Úsalo en todo formulario
 * que no guarde un borrador en el celular. Al salir de la pantalla deja de contar.
 */
export function useSinGuardar(hay: boolean): void {
  useEffect(() => (hay ? retenerActualizacion() : undefined), [hay])
}
