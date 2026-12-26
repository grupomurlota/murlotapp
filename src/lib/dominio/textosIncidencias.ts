/** Cómo se leen los pendientes del centro en pantalla. Los nombres de los estados están en `incidencias.ts`. */
import { estaCerrada, nombreEstado, type CategoriaIncidencia, type EstadoIncidencia, type LeTocaA } from './incidencias'

/** En el orden en que se ofrecen. */
export const NOMBRE_CATEGORIA: Record<CategoriaIncidencia, string> = {
  abasto: 'Falta material',
  envio: 'Hay que enviar',
  equipo: 'Equipo descompuesto',
  mantenimiento: 'Reparación',
  sanitaria: 'Salud de las aves',
  seguridad: 'Seguridad',
  otra: 'Otra cosa',
}

export const NOMBRE_LE_TOCA: Record<LeTocaA, string> = {
  centro: 'El centro',
  compras: 'Compras',
  logistica: 'Logística',
  direccion: 'Dirección',
  mvz: 'MVZ',
}

export const CATEGORIAS = Object.keys(NOMBRE_CATEGORIA) as CategoriaIncidencia[]
export const LES_TOCA = Object.keys(NOMBRE_LE_TOCA) as LeTocaA[]

/** Lo que sigue después de este estado; nulo si ya se cerró. */
export function siguienteEstado(estado: EstadoIncidencia): EstadoIncidencia | null {
  if (estaCerrada(estado)) return null
  return estado === 'abierta' ? 'en_atencion' : 'resuelta'
}

/** Texto del botón que lo pasa a ese estado: «Marcar en camino», «Marcar recibido». */
export function textoMarcar(categoria: CategoriaIncidencia, estado: EstadoIncidencia): string {
  if (estado === 'cancelada') return 'Cancelar pendiente'
  if (estado === 'abierta') return 'Volver a abrir'
  return `Marcar ${nombreEstado(categoria, estado).toLowerCase()}`
}
