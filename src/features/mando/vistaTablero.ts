import { enLista, plural } from '../../components/trenteraConteo'
import { fechaCorta, sumarDiasFecha } from '../../lib/dominio/fechas'
import { corteDelInforme, rangoDelInforme } from '../../lib/dominio/informe'
import type { CatalogoRed } from '../../lib/mando/cumplimiento'
import {
  INDICADORES,
  NOMBRE_BLOQUE,
  rutinasPorCorte,
  type BloqueRed,
  type CentroRed,
  type CifraRed,
  type ClaveIndicador,
  type IndicadoresRed,
  type PuntoTendencia,
  type RutinasRed,
  type SemanaRed,
} from '../../lib/mando/tablero'
import type { Alerta, DatosReportes } from './useDatosMando'
import type { DatosTablero } from './useTablero'

/* Cómo se arma la pantalla de toda la red (lógica pura, sin React). */

export const PERIODOS = [4, 12, 26] as const
export const PERIODO_INICIAL = 12

/** «5 dic a 11 dic». */
export function textoCorte(corte: string): string {
  const { desde, hasta } = rangoDelInforme(corte)
  return `${fechaCorta(desde)} a ${fechaCorta(hasta)}`
}

/** «5 dic a 11 dic» en una lista para elegir. El año, solo si no es el de hoy: con letra grande no cabe. */
export function textoOpcion(corte: string, hoy: string): string {
  const anio = rangoDelInforme(corte).hasta.slice(0, 4)
  return `${textoCorte(corte)}${anio === hoy.slice(0, 4) ? '' : ` de ${anio}`}`
}

/** Las semanas que se pueden abrir, de la más reciente a la más vieja. La primera va en curso. */
export function opcionesDeSemana(hoy: string): { corte: string; texto: string }[] {
  const completa = corteDelInforme(hoy)
  const enCurso = sumarDiasFecha(completa, 7)
  const dias = [0, 1, 2, 3, 4, 5, 6].filter((n) => sumarDiasFecha(completa, n) <= hoy).length
  return [
    { corte: enCurso, texto: `${textoCorte(enCurso)}, en curso, día ${dias} de 7` },
    ...Array.from({ length: 26 }, (_, i) => sumarDiasFecha(completa, -7 * i)).map((corte) => ({ corte, texto: textoOpcion(corte, hoy) })),
  ]
}

/** Los centros con alertas críticas abiertas de esa semana, todos: nombrar solo uno diría que los demás van bien. Nula si no hay. */
export function fraseDeCriticas(red: IndicadoresRed, semana: SemanaRed, alertas: readonly Alerta[]): string | null {
  const criticas = alertas.filter((a) => a.severidad === 'critica' && a.estado === 'abierta' && a.fecha >= semana.desde && a.fecha <= semana.hasta)
  const cuantas = (c: CentroRed) => criticas.filter((a) => a.centro_id === c.id).length
  const centros = red.centros.filter((c) => cuantas(c) > 0).sort((a, b) => cuantas(b) - cuantas(a) || a.nombre.localeCompare(b.nombre, 'es'))
  if (centros.length === 0) return null
  const total = centros.reduce((t, c) => t + cuantas(c), 0)
  const quienes = `${enLista(centros.map((c) => c.nombre))} ${centros.length === 1 ? 'necesita' : 'necesitan'} atención`
  return `${quienes}: ${plural(total, 'alerta crítica abierta', 'alertas críticas abiertas')} del ${textoCorte(semana.corte)}.`
}

/** Hay una por parvada y por día: «81 de 95 días» en una semana no se entiende. */
export const textoBitacoras = ({ dias, posibles }: { dias: number; posibles: number }) => `Bitácoras hechas: ${dias} de ${posibles}`

/** Las rutinas por semana de los centros donde la persona las puede ver. */
export function rutinasDeLaRed({ red, tareas, tardias }: DatosTablero, catalogo: CatalogoRed, veRutinas: (centro: CentroRed) => boolean): RutinasRed {
  const { hoy } = red
  return new Map(
    red.centros
      .filter((c) => c.arrancado && veRutinas(c))
      // Solo las semanas en que ya usaba la app: antes no hay nada que contar.
      .map((c) => [c.id, rutinasPorCorte(catalogo, { ...c, activo: true }, red.semanas.filter((s) => c.semanas.some((x) => x.corte === s.corte)), hoy, tareas, c.arranque, tardias)]),
  )
}

/** Las rutinas por semana, según lo que el Mando ya leyó de la persona. */
export function rutinasQueVe(tablero: DatosTablero, datos: Pick<DatosReportes, 'catalogo' | 'centros'>): RutinasRed {
  // Un centro inactivo no viene en `datos`: ahí deciden los permisos del informe, que son de los mismos roles.
  return rutinasDeLaRed(tablero, datos.catalogo, (c) => datos.centros.find((r) => r.centro.id === c.id)?.veRutinas ?? !c.sin_permiso.includes('informe'))
}

/** ¿El rol de la persona incluye ese indicador en ese centro? */
export function veIndicador(centro: CentroRed, clave: ClaveIndicador, rutinas: RutinasRed): boolean {
  const { bloque } = INDICADORES[clave]
  return bloque === 'rutinas' ? rutinas.has(centro.id) : !centro.sin_permiso.includes(bloque)
}

/**
 * Un centro que solo junta huevo por área (R-03) no puede dar postura: esa rutina no pide cuántas aves hay. No
 * es un dato que alguien olvidó.
 */
export function noSeMide(centro: CentroRed, clave: ClaveIndicador): boolean {
  if (clave !== 'postura' && clave !== 'incubable') return false
  const hay = (llave: 'huevo_ponedoras' | 'huevo_reproductoras') => centro.semanas.some((s) => typeof s.produccion?.[llave] === 'number')
  return hay('huevo_ponedoras') && !hay('huevo_reproductoras')
}

/**
 * El centro no tiene esa semana las aves de esa cifra: ninguna, o solo las que están en crecimiento, que no ponen.
 * Tampoco es un dato que alguien olvidó.
 */
export function noAplica(centro: CentroRed, clave: ClaveIndicador, corte: string): boolean {
  const suya = centro.semanas.find((s) => s.corte === corte)
  if (!suya || INDICADORES[clave].bloque !== 'produccion' || centro.sin_permiso.includes('produccion')) return false
  const p = suya.produccion
  if (p === null) return true
  if (clave !== 'huevo' && clave !== 'postura' && clave !== 'incubable') return false
  const aves = (p.hembras ?? 0) + (p.machos ?? 0)
  return p.huevo_reproductoras === null && p.huevo_ponedoras === null && aves > 0 && suya.crecimiento?.aves === aves
}

/** Por qué un centro no está en la cifra de toda la red. En la postura se dice siempre: es un promedio, y no se nota quién falta. */
export function quienesNoEntran(red: IndicadoresRed, clave: ClaveIndicador, corte: string, { medida, sinDato }: Pick<CifraRed, 'medida' | 'sinDato'>): string[] {
  if (medida === null) return []
  const suyos = red.centros.filter((c) => sinDato.includes(c.nombre))
  const nombres = (cuales: CentroRed[]) => enLista(cuales.map((c) => c.nombre))
  const sinMedir = suyos.filter((c) => noSeMide(c, clave))
  const sinAves = suyos.filter((c) => !sinMedir.includes(c) && noAplica(c, clave, corte))
  const faltan = suyos.filter((c) => !sinMedir.includes(c) && !sinAves.includes(c))
  const noEntran = (cuales: CentroRed[]) => `No ${cuales.length === 1 ? 'entra' : 'entran'} ${nombres(cuales)}`
  return [
    clave === 'postura' && sinMedir.length > 0 ? `${noEntran(sinMedir)}, ahí no se mide` : '',
    clave === 'postura' && sinAves.length > 0 ? `${noEntran(sinAves)}, no ${sinAves.length === 1 ? 'tiene' : 'tienen'} gallinas en postura` : '',
    faltan.length > 0 ? `Sin dato de ${nombres(faltan)}` : '',
  ].filter(Boolean)
}

/** Lo que la persona no puede ver, en palabras: un hueco sin explicar parece una falta de captura. */
export function frasesSinPermiso(red: IndicadoresRed, rutinas: RutinasRed): string[] {
  const porLista = new Map<string, string[]>()
  const centros = red.centros.filter((c) => c.arrancado)
  for (const c of centros) {
    const faltan = [...c.sin_permiso.map((b: BloqueRed) => NOMBRE_BLOQUE[b]), ...(rutinas.has(c.id) ? [] : ['rutinas'])]
    if (faltan.length > 0) porLista.set(enLista(faltan), [...(porLista.get(enLista(faltan)) ?? []), c.nombre])
  }
  return [...porLista].map(([lista, nombres]) => (nombres.length === centros.length ? `Tu rol no incluye: ${lista}.` : `En ${enLista(nombres)}, tu rol no incluye: ${lista}.`))
}

/** El tope de la escala: el número redondo que sigue del mayor. Un porcentaje no pasa de 100. */
export function topeDeEscala(clave: ClaveIndicador, series: readonly (readonly PuntoTendencia[])[]): number {
  const mayor = Math.max(0, ...series.flat().map((p) => p.valor ?? 0))
  if (mayor === 0) return 1
  const base = 10 ** Math.floor(Math.log10(mayor))
  const tope = Number(([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base >= mayor)! * base).toPrecision(3))
  return INDICADORES[clave].tipo === 'porcentaje' ? Math.min(tope, 100) : tope
}

/** Tramos de puntos seguidos: donde falta un dato, la línea se corta. */
export function tramosConDato(puntos: readonly PuntoTendencia[]): number[][] {
  const tramos: number[][] = []
  puntos.forEach((p, i) => {
    if (p.valor === null) return
    if (i > 0 && puntos[i - 1]!.valor !== null) tramos.at(-1)!.push(i)
    else tramos.push([i])
  })
  return tramos
}
