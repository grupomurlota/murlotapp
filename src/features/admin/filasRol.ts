import { ROLES_DE_RED, type RolInterno } from '../../../supabase/functions/_shared/usuarios'

/** Un renglón del editor de roles. `centro_id` nulo = toda la red (o sin elegir). */
export interface FilaRol {
  rol: RolInterno
  centro_id: string | null
}

export interface Centro {
  id: string
  nombre: string
  activo?: boolean
}

export const nombreCentro = (c: Centro) => (c.activo === false ? `${c.nombre} (inactivo)` : c.nombre)

/** Las filas sin copias: el mismo rol en el mismo centro, una vez. */
export function sinRepetir(filas: FilaRol[]): FilaRol[] {
  return [...new Map(filas.map((f) => [`${f.rol}|${f.centro_id ?? ''}`, f])).values()]
}

/** Mensaje de lo que falta corregir antes de enviar, o nulo. */
export function revisarFilas(filas: FilaRol[]): string | null {
  if (filas.length === 0) return 'Elige al menos un rol.'
  if (filas.some((f) => f.centro_id === null && !ROLES_DE_RED.includes(f.rol))) return 'Ese rol necesita un centro.'
  if (sinRepetir(filas).length !== filas.length) return 'Hay un rol repetido.'
  return null
}
