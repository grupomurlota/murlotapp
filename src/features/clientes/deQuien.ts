import type { Medio } from '../../lib/dominio/medios'
import type { Cliente } from './datosClientes'

/** De quién es lo que se registra y cómo llegó. Vacío: falta elegirlo. */
export interface DeQuien {
  organizacion: string
  granja: string
  medio: Medio | ''
}

/** Con un solo cliente ya va elegido. */
export const sinElegir = (clientes: readonly Cliente[]): DeQuien => ({ organizacion: clientes.length === 1 ? clientes[0]!.id : '', granja: '', medio: '' })

/** Lo que falta, en el orden de la pantalla. */
export const faltaDeQuien = ({ organizacion, medio }: DeQuien): [campo: string, mensaje: string][] => [
  ...(organizacion ? [] : [['cliente', 'Elige el cliente.'] as [string, string]]),
  ...(medio ? [] : [['medio', 'Elige cómo llegó.'] as [string, string]]),
]

export const datosDeQuien = ({ organizacion, granja, medio }: DeQuien) => ({ organizacion_id: organizacion, granja_id: granja || null, medio })
