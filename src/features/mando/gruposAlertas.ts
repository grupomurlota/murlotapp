import { enLista, plural } from '../../components/trenteraConteo'
import { diasEntreFechas } from '../../lib/dominio/fechas'
import { nombreCentro } from '../../lib/nombreCentro'
import { conUnidad, palabraLimite } from './formatoAlertas'
import type { Alerta, Indicador } from './useDatosMando'

/** Alertas en palabras para el Mando: se juntan las que hablan de lo mismo (lógica pura, sin React). */

/** El mismo problema en varios días: mismo centro, parvada (o lote), indicador y severidad. */
export interface GrupoAlertas {
  id: string
  indicador: Indicador
  centro_id: string
  severidad: Alerta['severidad']
  /** De la más reciente a la más antigua. Cada una conserva su clave y se atiende por separado. */
  alertas: Alerta[]
  /** La del valor más lejos del límite. */
  peor: Alerta
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** La clave sin su fecha: «indicador:parvada, lote o centro». */
const claveSinFecha = (clave: string) => clave.replace(/:\d{4}-\d{2}-\d{2}$/, '')

export const idGrupo = (a: Pick<Alerta, 'clave' | 'severidad'>) => `${claveSinFecha(a.clave)}:${a.severidad}`

/** En estos, la peor cifra es la más alta; en los demás, la más baja. */
const MAS_ES_PEOR: readonly Indicador[] = ['mortalidad_diaria', 'caida_postura', 'falta_captura']

/** Conserva el orden en que llegan: el grupo va donde está su primera alerta. */
export function agruparAlertas(alertas: readonly Alerta[]): GrupoAlertas[] {
  const grupos = new Map<string, Alerta[]>()
  for (const a of alertas) {
    const id = idGrupo(a)
    grupos.set(id, [...(grupos.get(id) ?? []), a])
  }
  return [...grupos].map(([id, suyas]) => {
    const recientes = [...suyas].sort((a, b) => b.fecha.localeCompare(a.fecha))
    const primera = recientes[0]!
    const masEsPeor = MAS_ES_PEOR.includes(primera.indicador)
    const peor = recientes.reduce((x, y) => ((masEsPeor ? y.valor > x.valor : y.valor < x.valor) ? y : x))
    return { id, indicador: primera.indicador, centro_id: primera.centro_id, severidad: primera.severidad, alertas: recientes, peor }
  })
}

export const PROBLEMA: Record<Indicador, string> = {
  mortalidad_diaria: 'Mortalidad alta',
  postura_minima: 'Postura baja',
  caida_postura: 'Caída de postura',
  nacimiento_minimo: 'Nacimiento bajo',
  dias_alimento_minimo: 'Queda poco alimento',
  falta_captura: 'Rutinas sin capturar',
}

/** De qué se trata: la parvada, el lote o el asunto del centro. */
export function asuntoDe(g: Pick<GrupoAlertas, 'indicador' | 'peor'>): string {
  if (g.indicador === 'dias_alimento_minimo') return 'Alimento del centro'
  if (g.indicador === 'falta_captura') return PROBLEMA.falta_captura
  return g.peor.lugar ?? PROBLEMA[g.indicador]
}

/** Para la lista de toda la red: «Mortalidad en Veranda». */
export function tituloEnCentro(g: Pick<GrupoAlertas, 'indicador'>, centro: string): string {
  return `${{ ...PROBLEMA, mortalidad_diaria: 'Mortalidad', dias_alimento_minimo: 'Poco alimento' }[g.indicador]} en ${centro}`
}

/** «hoy», «ayer», «hace 3 días». */
export function haceDias(fecha: string, hoy: string): string {
  const dias = diasEntreFechas(fecha, hoy)
  return dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`
}

/** «Mortalidad alta, hoy» o «Mortalidad alta, 2 días». */
export function detalleGrupo(g: GrupoAlertas, hoy: string): string {
  const cuando = g.alertas.length > 1 ? `${g.alertas.length} días` : haceDias(g.peor.fecha, hoy)
  // En estos dos, el título del renglón ya dice cuál es el problema.
  if (g.indicador === 'falta_captura') return mayuscula(cuando)
  if (g.indicador === 'dias_alimento_minimo') return PROBLEMA.dias_alimento_minimo
  return `${PROBLEMA[g.indicador]}, ${cuando}`
}

/** «Ayer» o «2 días, desde hace 11 días». */
export function cuandoGrupo(g: GrupoAlertas, hoy: string): string {
  const antigua = haceDias(g.alertas[g.alertas.length - 1]!.fecha, hoy)
  return g.alertas.length === 1 ? mayuscula(antigua) : `${g.alertas.length} días, desde ${antigua}`
}

/** «Veranda, desde hace 14 días»: cuánto lleva abierta la más antigua. */
export function antiguedadGrupo(g: GrupoAlertas, centro: string, hoy: string): string {
  const antigua = g.alertas[g.alertas.length - 1]!
  if (g.alertas.length === 1) return centro
  const hace = haceDias(antigua.fecha, hoy)
  return `${centro}, desde ${hace}`
}

/** La cifra del renglón: la peor del grupo; en rutinas, cuántas faltan en total. */
export function cifraGrupo(g: GrupoAlertas): { valor: string; limite: string | null } {
  if (g.indicador === 'falta_captura') return { valor: conUnidad(g.alertas.reduce((s, a) => s + a.valor, 0), g.indicador), limite: null }
  return { valor: conUnidad(g.peor.valor, g.indicador), limite: `${palabraLimite(g.indicador)} ${conUnidad(g.peor.umbral, g.indicador)}` }
}

const CIFRAS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce']

/** Del 1 al 12 con letra, como se escribe en un título; de ahí en adelante, con número. */
export function conLetra(n: number, genero: 'f' | 'm' = 'f'): string {
  if (n === 1 && genero === 'm') return 'un'
  return CIFRAS[n] || String(n)
}

/** «en dos centros» o «en CIIDENNA Veranda». */
function dondeEstan(alertas: readonly Alerta[], nombres: ReadonlyMap<string, string>): string {
  const centros = [...new Set(alertas.map((a) => a.centro_id))]
  if (centros.length !== 1) return `en ${conLetra(centros.length, 'm')} centros`
  const nombre = nombres.get(centros[0]!)
  return nombre ? `en ${nombreCentro(nombre)}` : 'en un centro'
}

/** El estado de la red en una frase: «Seis alertas críticas en dos centros». */
export function fraseRed(abiertas: readonly Alerta[], nombres: ReadonlyMap<string, string>): string {
  const criticas = abiertas.filter((a) => a.severidad === 'critica')
  if (criticas.length > 0) {
    return `${mayuscula(conLetra(criticas.length))} ${criticas.length === 1 ? 'alerta crítica' : 'alertas críticas'} ${dondeEstan(criticas, nombres)}`
  }
  if (abiertas.length > 0) {
    return `${mayuscula(conLetra(abiertas.length, 'm'))} ${abiertas.length === 1 ? 'aviso' : 'avisos'} ${dondeEstan(abiertas, nombres)}`
  }
  return 'No hay alertas abiertas'
}

/**
 * Título de Alertas: «Cuatro parvadas en alerta crítica». Si alguna crítica no es de una parvada
 * (alimento, rutinas, un lote), se cuentan las alertas, como en Red.
 */
export function fraseAlertas(abiertas: readonly Alerta[], nombres: ReadonlyMap<string, string>): string {
  const criticas = abiertas.filter((a) => a.severidad === 'critica')
  if (criticas.length === 0 || criticas.some((a) => !a.parvada_id)) return fraseRed(abiertas, nombres)
  const parvadas = new Set(criticas.map((a) => a.parvada_id)).size
  return `${mayuscula(conLetra(parvadas))} ${parvadas === 1 ? 'parvada' : 'parvadas'} en alerta crítica`
}

/** «6 alertas críticas y 9 avisos». */
export function cuentaAlertas(alertas: readonly Alerta[]): string {
  const criticas = alertas.filter((a) => a.severidad === 'critica').length
  const avisos = alertas.length - criticas
  return enLista([criticas ? plural(criticas, 'alerta crítica', 'alertas críticas') : '', avisos ? plural(avisos, 'aviso', 'avisos') : ''].filter(Boolean))
}

/** Dónde pasa, para «Mortalidad alta en tres parvadas». */
const LUGARES: Partial<Record<Indicador, [string, string, 'f' | 'm']>> = {
  mortalidad_diaria: ['parvada', 'parvadas', 'f'],
  postura_minima: ['parvada', 'parvadas', 'f'],
  caida_postura: ['parvada', 'parvadas', 'f'],
  nacimiento_minimo: ['lote', 'lotes', 'm'],
}

/** Por qué está así un centro, en una frase, con lo más grave que tiene abierto. */
export function motivoAlertas(abiertas: readonly Alerta[], hoy: string): string {
  const criticas = abiertas.filter((a) => a.severidad === 'critica')
  const grupos = agruparAlertas(criticas.length > 0 ? criticas : abiertas)
  if (grupos.length === 1) {
    const g = grupos[0]!
    const { valor } = cifraGrupo(g)
    const cuando = g.alertas.length > 1 ? `${g.alertas.length} días` : haceDias(g.peor.fecha, hoy)
    if (g.indicador === 'falta_captura') return `${PROBLEMA.falta_captura}: ${valor}, ${cuando}`
    if (g.indicador === 'dias_alimento_minimo') return `Queda alimento para ${valor}`
    return `${PROBLEMA[g.indicador]} en ${(g.peor.lugar ?? 'una parvada').replace(/^Lote /, 'el lote ')}: ${valor}, ${cuando}`
  }
  const porIndicador = new Map<Indicador, GrupoAlertas[]>()
  for (const g of grupos) porIndicador.set(g.indicador, [...(porIndicador.get(g.indicador) ?? []), g])
  const partes = [...porIndicador].map(([indicador, suyos]) => {
    const lugar = LUGARES[indicador]
    if (!lugar) return PROBLEMA[indicador]
    const [uno, varios, genero] = lugar
    return `${PROBLEMA[indicador]} en ${conLetra(suyos.length, genero)} ${suyos.length === 1 ? uno : varios}`
  })
  return enLista(partes.map((p, i) => (i === 0 ? p : p.charAt(0).toLowerCase() + p.slice(1))))
}
