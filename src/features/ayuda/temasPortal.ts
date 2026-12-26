import { m } from '../../lib/idioma/idioma'
import type { TipoCliente } from '../../lib/supabase/tipos'
import type { TemaAyuda } from './temas'

/**
 * Dudas de Ayuda en el portal, por pantalla y en «usted». Van dentro de la app para leerse sin señal. Si cambia lo que
 * dice una pantalla, se cambia aquí su respuesta. Se traducen al pintarlas.
 */
export interface TemaPortal extends Pick<TemaAyuda, 'id' | 'pantalla' | 'pregunta' | 'respuesta'> {
  /** A quién le toca; sin tipos, a todos. */
  tipos?: readonly TipoCliente[]
}

const DE_PROGRAMA: readonly TipoCliente[] = ['gobierno', 'fundacion']

const TEMAS_PORTAL: TemaPortal[] = [
  {
    id: 'avisos-campana',
    pantalla: m('Avisos'),
    pregunta: m('¿Qué es la campana?'),
    respuesta:
      m('Dice cuántos avisos nuevos tiene: respuestas a sus casos, cambios en sus solicitudes o entregas y documentos nuevos. Toque uno para abrirlo. Se guardan 30 días.'),
  },
  {
    id: 'granja-dato',
    pantalla: m('Mi granja'),
    tipos: ['productor'],
    pregunta: m('Un dato de mi granja no es correcto'),
    respuesta: m('Escríbanos en Incidencias y lo revisamos.'),
  },
  {
    id: 'pedidos-cambiar',
    pantalla: m('Mis pedidos'),
    tipos: ['empresa'],
    pregunta: m('¿Cómo cambio mi pedido?'),
    respuesta: m('Escríbanos en Incidencias. Aquí verá el cambio cuando quede hecho.'),
  },
  {
    id: 'programa-pdf',
    pantalla: m('Mi programa'),
    tipos: DE_PROGRAMA,
    pregunta: m('¿Cómo guardo el avance en PDF?'),
    respuesta: m('Toque «Imprimir o guardar PDF». Donde se elige la impresora, escoja guardar como PDF.'),
  },
  {
    id: 'programa-nombres',
    pantalla: m('Mi programa'),
    tipos: DE_PROGRAMA,
    pregunta: m('¿Por qué no veo nombres?'),
    respuesta: m('El avance se muestra en conteos para cuidar los datos de las personas.'),
  },
  {
    id: 'incidencias-cuando',
    pantalla: m('Incidencias'),
    pregunta: m('¿Cuándo me responden?'),
    respuesta: m('En horario de oficina. La campana le avisa cuando haya respuesta.'),
  },
  {
    id: 'solicitudes-quien-acepta',
    pantalla: m('Solicitudes'),
    tipos: ['productor', 'empresa', 'socio_ciidenna'],
    pregunta: m('¿Quién acepta la cotización?'),
    respuesta: m('El administrador de su organización. Aceptarla confirma la solicitud; no se paga aquí. Si ya no está vigente, puede pedir una nueva en la misma solicitud.'),
  },
  {
    id: 'cuenta-contrasena',
    pantalla: m('Su cuenta'),
    pregunta: m('Olvidé mi contraseña'),
    respuesta: m('Pida una contraseña temporal a su contacto en Grupo Murlota.'),
  },
  {
    id: 'cuenta-organizaciones',
    pantalla: m('Su cuenta'),
    pregunta: m('¿Cómo cambio de organización?'),
    respuesta: m('Si su cuenta entra a más de una, toque «Cambiar» arriba, junto al nombre, y elija cuál quiere ver. Inicio le dice si hay avisos nuevos en otra.'),
  },
  {
    id: 'cuenta-datos',
    pantalla: m('Su cuenta'),
    pregunta: m('¿Cómo pido ver, corregir o borrar mis datos?'),
    respuesta: m('Siga lo que dice el aviso de privacidad. Lo puede leer en Cuenta.'),
  },
  {
    id: 'cuenta-idioma',
    pantalla: m('Su cuenta'),
    pregunta: m('¿Cómo cambio el idioma?'),
    respuesta: m('En Cuenta, toque «View in English» para leer en inglés. Para regresar, toque «Ver en español». Los documentos y los mensajes no se traducen.'),
  },
]

/** Las dudas que le tocan a ese tipo de cliente, en el orden de la lista. */
export function temasPortal(tipo: TipoCliente): TemaPortal[] {
  return TEMAS_PORTAL.filter((t) => !t.tipos || t.tipos.includes(tipo))
}
