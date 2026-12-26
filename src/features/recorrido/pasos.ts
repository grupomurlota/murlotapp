import { m } from '../../lib/idioma/idioma'
import { ROLES_DE_RED, tieneAlgunRol } from '../../lib/supabase/roles'
import type { Espacio, RolApp } from '../../lib/supabase/roles'
import type { TipoCliente } from '../../lib/supabase/tipos'

/**
 * Pasos del recorrido inicial, por rol; en el portal, por tipo de cliente. Cada paso busca en la pantalla la primera de sus `anclas`
 * (atributo `data-recorrido`) que esté a la vista, y `textoDe` elige qué decir según cuál ganó.
 * Los del portal van con `m`: se traducen al pintarlos.
 */

export interface TextoPaso {
  titulo: string
  texto: string
}

export interface PasoRecorrido extends TextoPaso {
  anclas: string[]
  /** Lo que dice cuando ninguna de sus anclas está en la pantalla. No señala nada. */
  sinAncla?: TextoPaso
  /** Otro texto cuando gana esa ancla (por ejemplo, el botón «Menú» del celular). */
  porAncla?: Record<string, TextoPaso>
  dibujo?: 'foto'
}

export interface DefRecorrido {
  clave: string
  espacio: Espacio | 'portal'
  /** Se sube a mano cuando cambia una pantalla que el recorrido señala: así vuelve a salir. */
  version: number
  ruta: string
  pasos: PasoRecorrido[]
}

/** Anclas que son el botón amarillo de su pantalla. */
export const ANCLAS_AMARILLAS: readonly string[] = ['hoy-sigue', 'red-alertas']

// Centros

const CAPTURA_PASO_POR_PASO: PasoRecorrido = {
  anclas: ['hoy-sigue'],
  titulo: 'Captura paso por paso',
  texto: 'Este botón abre lo que sigue. La app pregunta una cosa a la vez y guarda sola lo que escribes.',
  sinAncla: {
    titulo: 'Captura paso por paso',
    texto: 'Al abrir una rutina, la app pregunta una cosa a la vez y guarda sola lo que escribes.',
  },
}

/** `cierre` se agrega al final cuando este es el último paso del recorrido. */
function pasoConexion(cierre = ''): PasoRecorrido {
  return {
    anclas: ['conexion'],
    titulo: 'Aquí ves si ya se envió',
    texto: `Sin señal puedes capturar igual: todo se guarda en tu celular y se envía solo. Si dice «por enviar», tócalo para ver qué falta.${cierre}`,
    sinAncla: {
      titulo: 'Sin señal también capturas',
      texto: `Todo se guarda en tu celular y se envía solo cuando vuelve la señal. En Más, Por enviar, ves qué falta.${cierre}`,
    },
  }
}

const CIERRE_CENTROS = ' Puedes repetir este recorrido en Más, Ayuda.'

const CENTROS_CAMPO: PasoRecorrido[] = [
  {
    anclas: ['hoy-trentera'],
    titulo: 'Esta es tu trentera',
    texto: 'Cada hueco es una rutina de hoy. Cuando la envías, aparece un huevo con palomita.',
    sinAncla: {
      titulo: 'Tu trentera',
      texto:
        'Cuando tengas rutinas, en Hoy verás tu trentera: un hueco por cada rutina del día. Al enviarla, aparece un huevo con palomita.',
    },
  },
  CAPTURA_PASO_POR_PASO,
  {
    anclas: [],
    dibujo: 'foto',
    titulo: 'Algunas rutinas piden foto',
    texto:
      'Toca «Tomar foto» y encuadra lo que dice la guía. La foto se guarda en tu celular y se envía con la captura.',
  },
  pasoConexion(CIERRE_CENTROS),
]

const CENTROS_RESPONSABLE: PasoRecorrido[] = [
  {
    anclas: ['hoy-trentera'],
    titulo: 'Tu trentera y lo que falta',
    texto: 'Cada hueco es una rutina de hoy que te toca capturar. Abajo dice cuántas faltan.',
    sinAncla: {
      titulo: 'Tu trentera y lo que falta',
      texto: 'Cuando tengas rutinas, en Hoy verás un hueco por cada una y cuántas te faltan.',
    },
  },
  CAPTURA_PASO_POR_PASO,
  {
    anclas: ['pestana-capturar'],
    titulo: 'Lo que no tiene horario',
    texto: 'En Capturar registras lo que pasa cuando pasa: una vacuna, un movimiento de aves, una entrega.',
  },
  pasoConexion(),
  {
    anclas: ['pestana-mas'],
    titulo: 'En Más está lo demás',
    texto: 'Vacunas, caja chica, lo que falta por enviar y la Ayuda, donde puedes repetir este recorrido.',
  },
]

const CENTROS_LOGISTICA: PasoRecorrido[] = [
  {
    anclas: [],
    titulo: 'Tus registros se hacen cuando ocurren',
    texto:
      'Una salida, una entrega o un acopio se capturan en el momento. Por eso Hoy puede verse sin rutinas.',
  },
  {
    anclas: ['pestana-capturar'],
    titulo: 'Empieza en Capturar',
    texto: 'Elige lo que pasó y la app te pregunta paso por paso.',
  },
  {
    anclas: [],
    dibujo: 'foto',
    titulo: 'Foto y firma',
    texto:
      'En una entrega, toma la foto de la nota con la firma completa de quien recibió. Se envía con la captura.',
  },
  pasoConexion(CIERRE_CENTROS),
]

const CENTROS_FORMACION: PasoRecorrido[] = [
  {
    anclas: ['barra'],
    titulo: 'Tu centro y tu conexión',
    texto:
      'En la barra de arriba ves en qué centro estás y si hay señal. Tus capturas de formación todavía no están disponibles en la app.',
  },
  {
    anclas: ['pestana-mas'],
    titulo: 'La Ayuda está en Más',
    texto: 'En Ayuda puedes repetir este recorrido, resolver dudas e instalar la app.',
  },
]

// Mando

interface OtrosTextos {
  menuAlertas?: string
  menuBoton: string
  sinAncla?: string
}

/** Paso que señala algo del menú. En el celular el menú está plegado: señala «Menú» y lo dice. */
function pasoDelMenu(anclas: string[], titulo: string, texto: string, otros: OtrosTextos): PasoRecorrido {
  return {
    anclas: [...anclas, 'menu-boton'],
    titulo,
    texto,
    porAncla: {
      ...(otros.menuAlertas ? { 'menu-alertas': { titulo, texto: otros.menuAlertas } } : {}),
      'menu-boton': { titulo, texto: otros.menuBoton },
    },
    ...(otros.sinAncla ? { sinAncla: { titulo, texto: otros.sinAncla } } : {}),
  }
}

const COMO_VA_CADA_CENTRO: PasoRecorrido = {
  anclas: ['red-semaforo'],
  titulo: 'Cómo va cada centro',
  texto:
    'Junto al nombre ves su estado con ícono y palabra: «Al día», «Atención», «Por arrancar» o cuántas alertas tiene. Abajo dice por qué.',
  sinAncla: {
    titulo: 'Cómo va cada centro',
    texto: 'Cuando tengas centros a la vista, cada uno trae su estado con ícono y palabra, y el motivo.',
  },
}

const MANDO_DIRECCION: PasoRecorrido[] = [
  COMO_VA_CADA_CENTRO,
  {
    anclas: ['red-trentera'],
    titulo: 'La trentera del mes',
    texto: 'Cada huevo es un día de los últimos 30: completo, a medias o sin capturar. El último es hoy.',
    sinAncla: {
      titulo: 'La trentera del mes',
      texto:
        'Cuando un centro ya captura con la app, en Red verás un huevo por cada día de los últimos 30: completo, a medias o sin capturar.',
    },
  },
  pasoDelMenu(
    ['red-alertas', 'menu-alertas'],
    'Las alertas',
    'Hay alertas abiertas. Este botón las abre, primero las críticas, para ver el dato y anotar qué se hizo.',
    {
      menuAlertas:
        'En Alertas están las que siguen abiertas, primero las críticas. Ábrelas para ver el dato y anotar qué se hizo.',
      menuBoton: 'Toca «Menú» y elige Alertas. Ahí están las que siguen abiertas, primero las críticas.',
      sinAncla: 'En Alertas, dentro del menú, están las que siguen abiertas, primero las críticas.',
    },
  ),
  pasoDelMenu(
    ['menu-indicadores'],
    'Indicadores',
    'Cómo va toda la red cada semana y su tendencia. Desde ahí abres los últimos 14 días de cada centro.',
    {
      menuBoton: 'Toca «Menú» y elige Indicadores. Ahí ves cómo va toda la red cada semana y su tendencia.',
    },
  ),
  pasoDelMenu(
    ['menu-administracion'],
    'Administración',
    'Centros, líneas genéticas, productos, usuarios y umbrales de alerta. Puedes repetir este recorrido en Ayuda, en este menú.',
    {
      menuBoton:
        'Toca «Menú» y elige Administración: centros, líneas genéticas, productos, usuarios y umbrales. En el mismo menú está Ayuda, para repetir este recorrido.',
    },
  ),
]

const ATENDER_EN_ALERTAS = 'En Alertas, abre una, revisa el dato y anota qué se hizo. Queda con tu nombre.'

const MANDO_MVZ: PasoRecorrido[] = [
  COMO_VA_CADA_CENTRO,
  pasoDelMenu(
    ['red-alertas', 'menu-alertas'],
    'Atiende una alerta',
    'Este botón abre las alertas. Abre una, revisa el dato y anota qué se hizo. Queda con tu nombre.',
    {
      menuAlertas: ATENDER_EN_ALERTAS,
      menuBoton:
        'Toca «Menú» y elige Alertas. Abre una, revisa el dato y anota qué se hizo. Queda con tu nombre.',
      sinAncla: ATENDER_EN_ALERTAS,
    },
  ),
  pasoDelMenu(
    ['menu-indicadores'],
    'Mortalidad y postura',
    'En Indicadores comparas los centros por semana y abres los últimos 14 días de cada uno.',
    { menuBoton: 'Toca «Menú» y elige Indicadores: comparas los centros por semana y abres sus últimos 14 días.' },
  ),
  pasoDelMenu(
    ['menu-administracion'],
    'Umbrales',
    'En Administración defines desde qué valor se abre una alerta. Puedes repetir este recorrido en Ayuda, en este menú.',
    {
      menuBoton:
        'Toca «Menú» y elige Administración: ahí defines desde qué valor se abre una alerta. En el mismo menú está Ayuda, para repetir este recorrido.',
    },
  ),
]

const MANDO_RED: PasoRecorrido[] = [
  {
    anclas: ['red-frase'],
    titulo: 'La red de centros',
    texto:
      'En Red ves los centros que te tocan. Si tu rol no incluye un dato, la app lo dice en lugar de dejarlo en blanco.',
  },
  pasoDelMenu(['menu-indicadores'], 'Indicadores', 'Las cifras por centro que tu rol puede ver.', {
    menuBoton: 'Toca «Menú» y elige Indicadores: las cifras por centro que tu rol puede ver.',
  }),
  pasoDelMenu(
    ['menu-ayuda'],
    'Ayuda',
    'En Ayuda puedes repetir este recorrido, resolver dudas e instalar la app.',
    {
      menuBoton:
        'Toca «Menú» y elige Ayuda: ahí puedes repetir este recorrido, resolver dudas e instalar la app.',
    },
  ),
]

// Portal

/** `texto` señala («Aquí ve…»); `enInicio` dice lo mismo cuando no hay qué señalar. */
function pasoInicioPortal(titulo: string, texto: string, enInicio: string): PasoRecorrido {
  return { anclas: ['portal-inicio'], titulo, texto, sinAncla: { titulo, texto: enInicio } }
}

const PORTAL_BIBLIOTECA: PasoRecorrido = {
  anclas: ['portal-biblioteca'],
  titulo: m('Manuales y guías'),
  texto: m('En Biblioteca están los documentos que compartimos con usted.'),
}

const PORTAL_INCIDENCIAS: PasoRecorrido = {
  anclas: ['portal-incidencias'],
  titulo: m('Si algo pasa, escríbanos'),
  texto: m('En Incidencias nos cuenta qué pasó y lee nuestra respuesta. Puede agregar fotos.'),
}

const PORTAL_SOLICITUDES: PasoRecorrido = {
  anclas: ['portal-solicitudes'],
  titulo: m('Pida lo que necesita'),
  texto: m('En Solicitudes elige productos y le preparamos una cotización.'),
}

const PORTAL_AYUDA: PasoRecorrido = {
  anclas: ['portal-ayuda'],
  titulo: m('Aquí está la Ayuda'),
  texto: m('Resuelve dudas y puede repetir este recorrido cuando quiera.'),
  sinAncla: {
    titulo: m('La Ayuda está en Inicio'),
    texto: m('Al final de Inicio, Ayuda resuelve dudas y puede repetir este recorrido cuando quiera.'),
  },
}

const RUTAS: Record<DefRecorrido['espacio'], string> = { centros: '/centros/hoy', mando: '/mando/red', portal: '/portal' }

function definir(espacio: DefRecorrido['espacio'], nombre: string, pasos: PasoRecorrido[]): DefRecorrido {
  return { clave: `${espacio}.${nombre}`, espacio, version: 1, ruta: RUTAS[espacio], pasos }
}

export const RECORRIDOS: Record<string, DefRecorrido> = {
  'centros.responsable': definir('centros', 'responsable', CENTROS_RESPONSABLE),
  'centros.campo': definir('centros', 'campo', CENTROS_CAMPO),
  'centros.logistica': definir('centros', 'logistica', CENTROS_LOGISTICA),
  'centros.formacion': definir('centros', 'formacion', CENTROS_FORMACION),
  'mando.direccion': definir('mando', 'direccion', MANDO_DIRECCION),
  'mando.mvz': definir('mando', 'mvz', MANDO_MVZ),
  'mando.red': definir('mando', 'red', MANDO_RED),
  'portal.productor': definir('portal', 'productor', [
    pasoInicioPortal(
      m('Su granja'),
      m('Aquí ve sus aves, las visitas y las capacitaciones de su granja.'),
      m('En Inicio ve sus aves, las visitas y las capacitaciones de su granja.'),
    ),
    PORTAL_BIBLIOTECA,
    PORTAL_INCIDENCIAS,
    PORTAL_SOLICITUDES,
    PORTAL_AYUDA,
  ]),
  'portal.empresa': definir('portal', 'empresa', [
    pasoInicioPortal(
      m('Sus pedidos'),
      m('Aquí ve sus próximas entregas y de dónde vino el huevo de las anteriores.'),
      m('En Inicio ve sus próximas entregas y de dónde vino el huevo de las anteriores.'),
    ),
    PORTAL_INCIDENCIAS,
    PORTAL_SOLICITUDES,
    PORTAL_AYUDA,
  ]),
  'portal.programa': definir('portal', 'programa', [
    pasoInicioPortal(
      m('Su programa'),
      m('Aquí ve el avance de su programa y sus documentos. Lo puede guardar en PDF.'),
      m('En Inicio ve el avance de su programa y sus documentos. Lo puede guardar en PDF.'),
    ),
    PORTAL_BIBLIOTECA,
    PORTAL_INCIDENCIAS,
    PORTAL_AYUDA,
  ]),
  'portal.socio': definir('portal', 'socio', [
    pasoInicioPortal(
      m('Su centro'),
      m('Aquí ve cómo va su centro cada semana.'),
      m('En Inicio ve cómo va su centro cada semana.'),
    ),
    PORTAL_INCIDENCIAS,
    PORTAL_SOLICITUDES,
    PORTAL_AYUDA,
  ]),
}

const DEL_PORTAL: Record<TipoCliente, string> = {
  productor: 'portal.productor',
  empresa: 'portal.empresa',
  gobierno: 'portal.programa',
  fundacion: 'portal.programa',
  socio_ciidenna: 'portal.socio',
}

/**
 * Qué recorrido le toca a cada rol. Con varios roles gana el primer renglón que coincida.
 * SUPUESTO: en Centros el orden es responsable, campo, logística y formación.
 */
const ORDEN: Record<Espacio, readonly (readonly [readonly RolApp[], string])[]> = {
  centros: [
    [['responsable_centro'], 'centros.responsable'],
    [['campo'], 'centros.campo'],
    [['logistica'], 'centros.logistica'],
    [['formacion'], 'centros.formacion'],
  ],
  mando: [
    [['direccion'], 'mando.direccion'],
    [['mvz'], 'mando.mvz'],
    [ROLES_DE_RED, 'mando.red'],
  ],
}

/** El recorrido que le toca en ese espacio, o nulo. */
export function recorridoDe(espacio: Espacio, roles: readonly RolApp[]): DefRecorrido | null {
  const suyo = ORDEN[espacio].find(([buscados]) => tieneAlgunRol(roles, buscados))
  return suyo ? (RECORRIDOS[suyo[1]] ?? null) : null
}

/** El recorrido del portal para ese tipo de cliente. */
export function recorridoPortal(tipo: TipoCliente): DefRecorrido {
  return RECORRIDOS[DEL_PORTAL[tipo]]!
}

/**
 * Título y texto según lo que se señala: `porAncla[ancla]`, `sinAncla` si `ancla` es nulo y el
 * paso tiene anclas, o los del paso.
 */
export function textoDe(paso: PasoRecorrido, ancla: string | null): TextoPaso {
  const otro = ancla === null ? (paso.anclas.length > 0 ? paso.sinAncla : undefined) : paso.porAncla?.[ancla]
  const { titulo, texto } = otro ?? paso
  return { titulo, texto }
}
