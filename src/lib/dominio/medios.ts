import { m } from '../idioma/idioma.ts'

/** Cómo llegó un caso o una solicitud que registró el equipo a petición del cliente (0046). */
export type Medio = 'llamada' | 'whatsapp' | 'visita' | 'correo'

/** Dentro de una frase: «Lo registramos a su petición, por teléfono». */
export const POR_MEDIO: Record<Medio, string> = {
  llamada: m('por teléfono'),
  whatsapp: m('por WhatsApp'),
  visita: m('en una visita'),
  correo: m('por correo'),
}

export const OPCIONES_MEDIO: { valor: Medio; etiqueta: string }[] = [
  { valor: 'llamada', etiqueta: 'Llamada' },
  { valor: 'whatsapp', etiqueta: 'WhatsApp' },
  { valor: 'visita', etiqueta: 'Visita' },
  { valor: 'correo', etiqueta: 'Correo' },
]
