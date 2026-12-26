import { Insignia } from '../../components/Insignia'
import type { EstadoCaso } from '../../lib/dominio/casos'

/** En qué va un caso. El texto lo da cada pantalla: el cliente y el equipo lo leen distinto. */
export function InsigniaEstadoCaso({ estado, texto }: { estado: EstadoCaso; texto: string }) {
  if (estado === 'resuelta' || estado === 'cerrada') return <Insignia estado="completo" texto={texto} />
  return <Insignia estado="pendiente" texto={texto} />
}
