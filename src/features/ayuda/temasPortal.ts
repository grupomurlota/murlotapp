import type { TipoCliente } from '../../lib/supabase/tipos'
import type { TemaAyuda } from './temas'

/**
 * Dudas de Ayuda en el portal, por pantalla y en «usted». Van dentro de la app para leerse sin señal. Si cambia lo que
 * dice una pantalla, se cambia aquí su respuesta.
 */
export interface TemaPortal extends Pick<TemaAyuda, 'id' | 'pantalla' | 'pregunta' | 'respuesta'> {
  /** A quién le toca; sin tipos, a todos. */
  tipos?: readonly TipoCliente[]
}

const DE_PROGRAMA: readonly TipoCliente[] = ['gobierno', 'fundacion']

const TEMAS_PORTAL: TemaPortal[] = [
  {
    id: 'avisos-campana',
    pantalla: 'Avisos',
    pregunta: '¿Qué es la campana?',
    respuesta:
      'Dice cuántos avisos nuevos tiene: respuestas a sus casos, cambios en sus solicitudes o entregas y documentos nuevos. Toque uno para abrirlo. Se guardan 30 días.',
  },
  {
    id: 'granja-dato',
    pantalla: 'Mi granja',
    tipos: ['productor'],
    pregunta: 'Un dato de mi granja no es correcto',
    respuesta: 'Escríbanos en Incidencias y lo revisamos.',
  },
  {
    id: 'pedidos-cambiar',
    pantalla: 'Mis pedidos',
    tipos: ['empresa'],
    pregunta: '¿Cómo cambio mi pedido?',
    respuesta: 'Escríbanos en Incidencias. Aquí verá el cambio cuando quede hecho.',
  },
  {
    id: 'programa-pdf',
    pantalla: 'Mi programa',
    tipos: DE_PROGRAMA,
    pregunta: '¿Cómo guardo el avance en PDF?',
    respuesta: 'Toque «Imprimir o guardar PDF». Donde se elige la impresora, escoja guardar como PDF.',
  },
  {
    id: 'programa-nombres',
    pantalla: 'Mi programa',
    tipos: DE_PROGRAMA,
    pregunta: '¿Por qué no veo nombres?',
    respuesta: 'El avance se muestra en conteos para cuidar los datos de las personas.',
  },
  {
    id: 'incidencias-cuando',
    pantalla: 'Incidencias',
    pregunta: '¿Cuándo me responden?',
    respuesta: 'En horario de oficina. La campana le avisa cuando haya respuesta.',
  },
  {
    id: 'solicitudes-quien-acepta',
    pantalla: 'Solicitudes',
    tipos: ['productor', 'empresa', 'socio_ciidenna'],
    pregunta: '¿Quién acepta la cotización?',
    respuesta: 'El administrador de su organización. Aceptarla confirma la solicitud; no se paga aquí. Si ya no está vigente, puede pedir una nueva en la misma solicitud.',
  },
  {
    id: 'cuenta-contrasena',
    pantalla: 'Su cuenta',
    pregunta: 'Olvidé mi contraseña',
    respuesta: 'Pida una contraseña temporal a su contacto en Grupo Murlota.',
  },
  {
    id: 'cuenta-organizaciones',
    pantalla: 'Su cuenta',
    pregunta: '¿Cómo cambio de organización?',
    respuesta: 'Si su cuenta entra a más de una, toque «Cambiar» arriba, junto al nombre, y elija cuál quiere ver. Inicio le dice si hay avisos nuevos en otra.',
  },
  {
    id: 'cuenta-datos',
    pantalla: 'Su cuenta',
    pregunta: '¿Cómo pido ver, corregir o borrar mis datos?',
    respuesta: 'Siga lo que dice el aviso de privacidad. Lo puede leer en Cuenta.',
  },
]

/** Las dudas que le tocan a ese tipo de cliente, en el orden de la lista. */
export function temasPortal(tipo: TipoCliente): TemaPortal[] {
  return TEMAS_PORTAL.filter((t) => !t.tipos || t.tipos.includes(tipo))
}
