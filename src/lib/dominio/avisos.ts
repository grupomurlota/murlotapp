/** Bandeja de avisos (RF-AVI-01). La calcula la base (`mis_avisos`, 0035); aquí solo se separa lo nuevo de lo ya visto. */
import { idiomaActual, m, t } from '../idioma/idioma.ts'
import { fechaCorta } from './fechas.ts'

export interface AvisoApp {
  /** No cambia mientras sea el mismo asunto. */
  id: string
  tipo: string
  critico: boolean
  titulo: string
  detalle: string
  centro_id: string | null
  centro: string | null
  /** Cuándo lo supo la base (ISO), no el día al que se refiere. */
  fecha: string
  /** Pantalla de la app a la que lleva. */
  ruta: string
}

export interface Bandeja {
  /** Hora de la base al calcularla. Es lo que se marca como visto: lo que llegue después sigue siendo nuevo. */
  calculado_en: string
  visto_hasta: string | null
  /** Temas que no se pudieron leer. */
  faltaron: string[]
  avisos: AvisoApp[]
}

/** La marca más reciente: la de la base o la que este aparato todavía no le manda. */
export function masReciente(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a || !b) return a ?? b ?? null
  return Date.parse(a) >= Date.parse(b) ? a : b
}

/** Sin marca, todo es nuevo. */
export const esNuevo = (aviso: Pick<AvisoApp, 'fecha'>, visto: string | null) => !visto || Date.parse(aviso.fecha) > Date.parse(visto)

/**
 * Los avisos del portal vienen de la base ya escritos en español (`portal_avisos`). Estas son sus frases, por tipo: lo que
 * va entre llaves es un folio, una fecha o un nombre. El título de un documento lo escribió una persona: no está aquí.
 */
const FRASES: Record<string, readonly string[]> = {
  caso: [
    m('Resolvimos su caso {folio}'),
    m('Le respondimos en su caso {folio}'),
    m('Registramos el problema que nos contó: caso {folio}'),
    m('Ábralo para ver la conversación.'),
    m('Ábralo para ver lo que anotamos. Si algo no es correcto, escríbanos ahí.'),
  ],
  solicitud: [
    m('Su cotización de la solicitud {folio} está lista'),
    m('Ábrala para revisarla.'),
    m('La cotización de su solicitud {folio} ya no está vigente'),
    m('Si todavía la necesita, pídanos una nueva desde la solicitud.'),
    m('Registramos la solicitud que nos hizo: {folio}'),
    m('Ábrala para ver lo que anotamos.'),
    m('Programamos la entrega de su solicitud {folio}'),
    m('Es para el {fecha}.'),
    m('Entregamos su solicitud {folio}'),
    m('Ábrala para ver qué incluyó.'),
    m('Cancelamos su solicitud {folio}'),
    m('Si tiene dudas, escríbanos en Incidencias.'),
  ],
  entrega: [
    m('Entregamos su pedido de {nombre}'),
    m('Fue el {fecha}.'),
    m('No habrá entrega en {nombre}'),
    m('Era la del {fecha}.'),
    m('Sí habrá entrega en {nombre}'),
    m('Será el {fecha}.'),
    m('Cambió la fecha de una entrega de {nombre}'),
    m('Era el {antes}. Será el {fecha}.'),
  ],
  documento: [m('Hay un documento nuevo'), m('Actualizamos un documento')],
  seguimiento: [m('Registramos una visita a {nombre}'), m('Registramos una capacitación de {nombre}'), m('Del {fecha}.')],
}
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «18 dic», como lo escribe `fecha_corta` en la base, en el idioma de la pantalla. */
function fechaDeLaBase(texto: string): string {
  const [dia = '', mes = ''] = texto.split(' ')
  const numero = MESES.indexOf(mes) + 1
  return numero > 0 && /^\d{1,2}$/.test(dia) ? fechaCorta(`2000-${String(numero).padStart(2, '0')}-${dia.padStart(2, '0')}`) : texto
}

/** Si `texto` es esa frase, lo que lleva en cada hueco. */
function huecosDe(frase: string, texto: string): Record<string, string> | null {
  const patron = frase.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+)')
  const encontrado = new RegExp(`^${patron}$`, 's').exec(texto)
  return encontrado ? { ...encontrado.groups } : null
}

function traducir(tipo: string, texto: string): string {
  for (const frase of FRASES[tipo] ?? []) {
    const valores = huecosDe(frase, texto)
    if (!valores) continue
    for (const cual of ['fecha', 'antes']) if (valores[cual]) valores[cual] = fechaDeLaBase(valores[cual])
    return t(frase, valores)
  }
  return texto
}

/** El aviso en el idioma de la pantalla. Una frase que esta versión de la app no conoce se queda como llegó. */
export function avisoEnIdioma(aviso: AvisoApp): AvisoApp {
  if (idiomaActual() === 'es') return aviso
  const detalle = aviso.tipo === 'documento' ? aviso.detalle : traducir(aviso.tipo, aviso.detalle)
  return { ...aviso, titulo: traducir(aviso.tipo, aviso.titulo), detalle }
}
