import { Insignia } from '../../components/Insignia'
import type { PorRenovar } from './datosSolicitudes'

/** Lo que pasa con una cotización que ya no está vigente, para el equipo. */
export const InsigniaPorRenovar = ({ estado }: { estado: PorRenovar }) => (
  <Insignia estado="aviso" icono={estado === 'vencida' ? 'pendiente' : 'campana'} texto={estado === 'vencida' ? 'La cotización venció' : 'El cliente pide una cotización nueva'} />
)
