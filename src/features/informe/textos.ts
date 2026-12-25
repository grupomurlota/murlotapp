import { NOMBRE_MOVIMIENTO } from '../../lib/dominio/aves'
import { fechaConAnio, fechaLarga } from '../../lib/dominio/fechas'
import type { DiferenciaInforme, LoteInforme, MovimientoInforme, ProductoInforme, RutinaFaltante, VacunaPendienteInforme } from '../../lib/mando/informe'
import { enLista, plural } from '../../components/trenteraConteo'
import { numero, numero1 } from '../centros/operacion/formato'
import { fechaCorta, unir } from '../centros/operacion/textos'

/* Cómo se lee el informe semanal, en Centros y en Mando: por eso no le habla de «tú» a nadie. */

const unDecimal = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** «70.0 %», siempre con un decimal: así se compara con la semana anterior de un vistazo. */
export function porcentaje(n: number | null | undefined): string {
  return n === null || n === undefined ? 'Sin dato' : `${unDecimal.format(n)}\u00a0%`
}

/** «Sábado 12 a viernes 18 de diciembre de 2026». El informe siempre escribe sus fechas: Red cuenta otra semana. */
export function textoSemana(desde: string, hasta: string): string {
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7)
  const inicio = mismoMes ? fechaLarga(desde).split(' de ')[0] : fechaLarga(desde)
  return unir(`${inicio} a ${fechaLarga(hasta).split(' ')[0]} ${fechaConAnio(hasta)}`)
}

const cuantos = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`

/** «381 hembras y 39 machos»; sin machos, solo las hembras. */
export function textoAves(hembras: number | null, machos: number | null): string {
  if (hembras === null && machos === null) return 'Sin dato'
  const partes = [hembras === null ? '' : cuantos(hembras, 'hembra', 'hembras'), machos ? cuantos(machos, 'macho', 'machos') : '']
  return enLista(partes.filter(Boolean)) || '0 aves'
}

/** «2 de 7 días con bitácora; la semana anterior, 1». */
export function textoDias(dias: number, anterior: number, de: string): string {
  return `${dias} de 7 días con ${de}; la semana anterior, ${anterior}`
}

const RUTINA: Record<string, string> = { 'R-01': 'bitácora', 'R-02': 'bitácora', 'R-10': 'limpieza', 'R-19': 'cierre', 'R-26': 'apertura' }

/** «14 dic, bitácora». */
export function textoOrigen(fecha: string, codigo: string): string {
  return unir(fechaCorta(fecha), RUTINA[codigo])
}

export const ESTADO_LOTE: Record<LoteInforme['estado'], string> = { cargado: 'Cargado', en_nacedora: 'En nacedora', eclosionado: 'Ya nació' }
export const BASE_NACIMIENTO = { nacedora: 'de los que pasaron a nacedora', ingresados: 'de los cargados' }
export const NOMBRE_CLASE = { primera: 'De primera', jumbo: 'Jumbo', segunda: 'De segunda' }

/** «Entradas 500 kg, consumo 120 kg»: solo lo que hubo. */
export function textoProducto(p: ProductoInforme): string {
  const cantidad = (que: string, n: number | null) => (n === null ? null : `${que} ${numero1(n)}\u00a0${p.unidad}`)
  return unir(cantidad('entradas', p.entradas), cantidad('salidas', p.salidas), cantidad('consumo', p.consumos))
}

/** «PRB-01, 10 hembras, de Caseta 1 a Caseta 2, 16 dic». */
export function textoMovimiento(m: MovimientoInforme): string {
  const sexadas = m.hembras !== null || m.machos !== null
  return unir(
    m.parvada_codigo ?? 'Sin parvada',
    sexadas ? textoAves(m.hembras, m.machos) : m.aves === null ? null : cuantos(m.aves, 'ave', 'aves'),
    m.parvada_destino_codigo ? `${m.tipo === 'separar' ? 'nueva parvada' : 'con'} ${m.parvada_destino_codigo}` : null,
    m.de_area && m.a_area ? `de ${m.de_area} a ${m.a_area}` : m.de_area ? `de ${m.de_area}` : m.a_area ? `a ${m.a_area}` : null,
    fechaCorta(m.fecha),
  )
}

export const nombreMovimiento = (tipo: string) => NOMBRE_MOVIMIENTO[tipo] ?? 'Movimiento'

/** Junta en un renglón la misma rutina del mismo lugar (y con el mismo motivo): «Bitácora, PRB-01: 14, 15 y 18 dic». */
export function agruparFaltantes(rutinas: readonly RutinaFaltante[]): { clave: string; nombre: string; detalle: string }[] {
  const grupos = new Map<string, RutinaFaltante[]>()
  for (const r of rutinas) {
    const clave = [r.codigo, r.lugar, r.motivo].join('|')
    grupos.set(clave, [...(grupos.get(clave) ?? []), r])
  }
  return [...grupos].map(([clave, suyas]) => {
    const { nombre, lugar, motivo } = suyas[0]!
    return { clave, nombre, detalle: unir(lugar, `${plural(suyas.length, 'día', 'días')}: ${enLista(suyas.map((r) => fechaCorta(r.fecha)))}`, motivo && `motivo: ${motivo}`) }
  })
}

/** «3 de enero al 4 de marzo de 2025»; si cambia el año, dice los dos. */
function entreFechas(desde: string, hasta: string): string {
  const inicio = fechaConAnio(desde)
  return `${desde.slice(0, 4) === hasta.slice(0, 4) ? inicio.replace(/ de \d{4}$/, '') : inicio} al ${fechaConAnio(hasta)}`
}

/** Las vacunas que nadie registró, en un renglón por parvada: cuántas, cuáles y entre qué fechas tocaban. */
export function agruparSinRegistro(vacunas: readonly VacunaPendienteInforme[]): { clave: string; codigo: string; cuales: string; cuando: string }[] {
  const grupos = new Map<string, VacunaPendienteInforme[]>()
  for (const v of vacunas) grupos.set(v.parvada_id, [...(grupos.get(v.parvada_id) ?? []), v])
  return [...grupos].map(([clave, suyas]) => {
    const fechas = suyas.map((v) => v.fecha_efectiva).sort()
    const [primera, ultima] = [fechas[0]!, fechas.at(-1)!]
    const dosis = new Map<string, number>()
    for (const v of suyas) dosis.set(v.nombre, (dosis.get(v.nombre) ?? 0) + 1)
    const nombres = [...dosis].map(([nombre, n]) => (n === 1 ? nombre : `${nombre} (${n} dosis)`))
    return {
      clave,
      codigo: suyas[0]!.parvada_codigo,
      cuales: `${plural(suyas.length, 'vacuna', 'vacunas')}: ${enLista(nombres)}`,
      cuando: primera === ultima ? `${suyas.length === 1 ? 'Tocaba' : 'Tocaban'} el ${fechaConAnio(primera)}` : `Tocaban del ${entreFechas(primera, ultima)}`,
    }
  })
}

const conUnidad = (v: number | string | null, vacio: string, unidad?: string): string => {
  if (v === null) return vacio
  if (unidad === '%' && typeof v === 'number') return porcentaje(v)
  return `${typeof v === 'number' ? numero1(v) : v}${unidad ? `\u00a0${unidad}` : ''}`
}

/** Los cambios de un mismo lugar, juntos: «Huevo: antes 400, ahora 490». */
export function agruparCambios(cambios: readonly DiferenciaInforme[]): { lugar: string; textos: string[] }[] {
  const grupos = new Map<string, string[]>()
  for (const c of cambios) {
    const texto = `${unir(c.dato)}: antes ${conUnidad(c.antes, 'no estaba', c.unidad)}, ahora ${conUnidad(c.ahora, 'ya no está', c.unidad)}`
    grupos.set(c.lugar, [...(grupos.get(c.lugar) ?? []), texto])
  }
  return [...grupos].map(([lugar, textos]) => ({ lugar, textos }))
}
