/**
 * Libro de aves en el celular (RF-CEN-08), sin React ni base de datos: a partir del último resumen
 * descargado aplica las capturas que la base todavía no tiene. Son las mismas reglas que
 * `libro_aves` y `resumen_aves` en la base; si cambia una, cambia la otra (tests/aves.libro.test.ts
 * comprueba que den lo mismo).
 *
 * - Orden: fecha efectiva, `orden`, id. La bitácora va al inicio de su día, antes que los
 *   movimientos de ese día: quien cuenta, cuenta las vivas, ya sin las muertas.
 * - Un conteo, un sexado con cantidades o un cierre FIJA las aves; lo demás suma o resta.
 * - Una mortalidad imposible (negativa o de más de un millón) cuenta como 0.
 * - El saldo va por sexo y sin tope. Se muestra desde 0, y `sin_cuadrar` es cuánto faltó.
 */
import type { AvesParvada } from '../offline/operacion'
import { aNumero, FUNCIONES_CALCULO } from '../routines/calcular'
import type { ValorCampo } from '../routines/tipos'
import type { Parvada } from '../supabase/tipos'

/** Cómo se lee el tipo de un movimiento de parvada (R-07) o de bodega (R-08). */
export const NOMBRE_MOVIMIENTO: Record<string, string> = {
  traslado: 'Traslado',
  separar: 'Separación de aves',
  juntar: 'Junta con otra parvada',
  salida_cliente: 'Salida a cliente',
  salida_centro: 'Salida a otro centro',
  descarte: 'Descarte',
  sexado: 'Sexado',
  entrada: 'Entrada',
  salida: 'Salida',
  consumo: 'Consumo',
  conteo: 'Conteo',
  cierre: 'Cierre de la parvada',
}

export interface CapturaParaAves {
  id: string
  /** Código de la rutina: solo R-01, R-02 y R-07 mueven aves. */
  codigo: string
  /** Día operativo, `AAAA-MM-DD`. */
  fecha: string
  /** Hora de la PRIMERA captura, ISO con zona: corregir no cambia el lugar del movimiento en el libro. */
  capturadoEn: string
  /** Si falta, se usa `datos.parvada`. */
  parvadaId: string | null
  datos: Record<string, unknown>
}

export interface EventoAves {
  capturaId: string
  parvadaId: string
  /** Fecha efectiva, `AAAA-MM-DD`. */
  fecha: string
  /** Lugar dentro del día, en milisegundos desde 1970. */
  orden: number
  clase: 'muerte' | 'salida' | 'traspaso' | 'entrada' | 'fija'
  /** En `fija`, las aves contadas; en las demás, lo que suman (+) o restan (−). */
  hembras: number
  machos: number
}

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function esFecha(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !RE_FECHA.test(valor)) return false
  const d = new Date(`${valor}T00:00:00Z`)
  // «2026-02-30» no existe: Date la recorre a marzo.
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor
}

const uuidONulo = (valor: unknown): string | null => (typeof valor === 'string' && RE_UUID.test(valor) ? valor.toLowerCase() : null)

/** Aves enteras de un campo, o nulo si está vacío o no se entiende. Redondea como la base. */
function enteras(valor: unknown): number | null {
  const n = aNumero(valor as ValorCampo)
  return n === null ? null : Math.sign(n) * Math.round(Math.abs(n)) || 0
}

/** Aves muertas de una bitácora, en negativo. Un número imposible cuenta como 0. */
function muertas(valor: unknown): number {
  const n = aNumero(valor as ValorCampo)
  return n === null || n < 0 || n > 1_000_000 ? 0 : 0 - (enteras(n) ?? 0)
}

/** Día en que ocurrió: el que anotó la persona, si es válido y no posterior a la captura; si no, el de la captura. */
export function fechaEfectiva(c: CapturaParaAves): string {
  const anotada = c.datos.fecha_movimiento
  return c.codigo === 'R-07' && esFecha(anotada) && anotada <= c.fecha ? anotada : c.fecha
}

/** Inicio del día en la Ciudad de México (sin horario de verano desde 2022, así que siempre −06:00). */
const inicioDelDia = (fecha: string): number => Date.parse(`${fecha}T00:00:00-06:00`)

/** Lo que una captura le hace a las aves: nada, un evento o, en una junta, uno por parvada. */
export function eventosDeCaptura(c: CapturaParaAves): EventoAves[] {
  const { datos } = c
  if (datos.anulado === true) return []
  const parvadaId = c.parvadaId ?? uuidONulo(datos.parvada)

  const evento = (parvada: string | null, clase: EventoAves['clase'], hembras: number, machos: number): EventoAves[] =>
    parvada === null
      ? []
      : [{
          capturaId: c.id,
          parvadaId: parvada,
          fecha: fechaEfectiva(c),
          // Con el reloj mal, un movimiento puede traer una hora anterior a su día: aun así va después de la bitácora.
          orden: clase === 'muerte' ? inicioDelDia(c.fecha) : Math.max(Date.parse(c.capturadoEn), inicioDelDia(c.fecha) + 1),
          clase,
          hembras,
          machos,
        }]

  if (c.codigo === 'R-01') return evento(parvadaId, 'muerte', muertas(datos.mortalidad_hembras), muertas(datos.mortalidad_machos))
  if (c.codigo === 'R-02') return evento(parvadaId, 'muerte', muertas(datos.mortalidad), 0)
  if (c.codigo !== 'R-07') return []

  const hembras = enteras(datos.hembras)
  const machos = enteras(datos.machos)
  // SUPUESTO: las aves anotadas sin sexo se cuentan como hembras; los machos solo viven en reproductoras.
  const h = hembras ?? (machos === null ? enteras(datos.aves) : null) ?? 0
  const m = machos ?? 0
  switch (datos.tipo) {
    case 'salida_cliente':
    case 'salida_centro':
    case 'descarte':
      return evento(parvadaId, 'salida', 0 - h, 0 - m)
    case 'separar':
      return evento(parvadaId, 'traspaso', 0 - h, 0 - m)
    case 'juntar':
      return [...evento(parvadaId, 'traspaso', 0 - h, 0 - m), ...evento(uuidONulo(datos.parvada_destino), 'entrada', h, m)]
    case 'entrada':
      return evento(parvadaId, 'entrada', h, m)
    case 'conteo':
    case 'sexado':
      // Un hueco no borra: solo fija si trae los dos números.
      return hembras === null || machos === null ? [] : evento(parvadaId, 'fija', hembras, machos)
    case 'cierre':
      return evento(parvadaId, 'fija', 0, 0)
    default:
      return []
  }
}

/** Resumen de una parvada que la base todavía no tiene (la acaba de crear una separación sin enviar). */
export function resumenInicial(p: Pick<Parvada, 'id' | 'hembras_iniciales' | 'machos_iniciales'>): AvesParvada {
  const alojadas = p.hembras_iniciales + p.machos_iniciales
  return {
    parvada_id: p.id,
    hembras_actuales: p.hembras_iniciales,
    machos_actuales: p.machos_iniciales,
    mortalidad_hembras_acumulada: 0,
    mortalidad_machos_acumulada: 0,
    salidas_acumuladas: 0,
    ultima_bitacora: null,
    entradas_acumuladas: 0,
    traspasos_acumulados: 0,
    aves_alojadas: alojadas,
    porcentaje_mortalidad_acumulada: FUNCIONES_CALCULO.porcentaje([0, alojadas]),
    ultimo_conteo_fecha: null,
    ultimo_conteo_orden: null,
    ultimo_conteo_diferencia: null,
    ultimo_evento_fecha: null,
    ultimo_evento_orden: null,
    sin_cuadrar: 0,
    saldo_hembras: p.hembras_iniciales,
    saldo_machos: p.machos_iniciales,
  }
}

/** Lugar en el libro. */
export type Momento = Pick<EventoAves, 'fecha' | 'orden'>

export function momento(fecha: string | null | undefined, orden: string | null | undefined): Momento | null {
  return fecha && orden ? { fecha, orden: Date.parse(orden) } : null
}

export function comparar(a: Momento, b: Momento): number {
  if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1
  return a.orden - b.orden
}

/** Suma a un acumulado; si la base no lo mandó o la persona no lo ve, así se queda. */
const mas = <T extends number | null | undefined>(acumulado: T, n: number): T => (acumulado == null ? acumulado : ((acumulado + n) as T))

/**
 * El resumen con esos eventos aplicados. Los de otra parvada se ignoran, y ninguno debe estar ya
 * contado en `base`. No cambia lo que recibe.
 *
 * Lo anterior al último conteo suma a los acumulados pero no mueve las aves; la diferencia de ese
 * conteo no se corrige hasta volver a descargar.
 *
 * `regresa`: ids de juntas cuyas aves vuelven a una parvada de la que descienden (ya estaban alojadas).
 * SUPUESTO: no regresan más de las que salieron de aquí a otra parvada; las de más le entraron de fuera y son nuevas.
 * Con varias juntas de regreso, las nuevas pueden salir de menos hasta volver a descargar.
 */
export function aplicarEventos(base: AvesParvada, eventos: readonly EventoAves[], opciones: { regresa?: ReadonlySet<string> } = {}): AvesParvada {
  const propios = eventos
    .filter((e) => e.parvadaId === base.parvada_id)
    .sort((a, b) => comparar(a, b) || (a.capturaId < b.capturaId ? -1 : a.capturaId > b.capturaId ? 1 : 0))
  if (propios.length === 0) return base

  const r = { ...base }
  let hembras = base.saldo_hembras ?? base.hembras_actuales
  let machos = base.saldo_machos ?? base.machos_actuales
  let fijado = momento(base.ultimo_conteo_fecha, base.ultimo_conteo_orden)
  let ultimo = momento(base.ultimo_evento_fecha, base.ultimo_evento_orden)
  // Las que salieron de aquí a otra parvada; si se están anulando traspasos, las que había antes.
  const traspasos = base.traspasos_acumulados ?? 0
  let porRegresar = Math.max(traspasos, propios.reduce((n, e) => (e.clase === 'traspaso' ? n - e.hembras - e.machos : n), traspasos))

  for (const e of propios) {
    const aves = e.hembras + e.machos
    if (e.clase === 'muerte') {
      r.mortalidad_hembras_acumulada = mas(r.mortalidad_hembras_acumulada, 0 - e.hembras)
      r.mortalidad_machos_acumulada = mas(r.mortalidad_machos_acumulada, 0 - e.machos)
      if (!r.ultima_bitacora || r.ultima_bitacora < e.fecha) r.ultima_bitacora = e.fecha
    } else if (e.clase === 'salida') {
      r.salidas_acumuladas = mas(r.salidas_acumuladas, 0 - aves)
    } else if (e.clase === 'traspaso') {
      r.traspasos_acumulados = mas(r.traspasos_acumulados, 0 - aves)
    } else if (e.clase === 'entrada') {
      r.entradas_acumuladas = mas(r.entradas_acumuladas, aves)
      const regresan = opciones.regresa?.has(e.capturaId) ? Math.min(Math.abs(aves), porRegresar) : 0
      porRegresar -= regresan
      // Al anular una junta, las aves vienen en negativo.
      r.aves_alojadas = mas(r.aves_alojadas, aves - Math.sign(aves) * regresan)
    }

    if (!ultimo || comparar(e, ultimo) > 0) {
      ultimo = e
      r.ultimo_evento_fecha = e.fecha
      r.ultimo_evento_orden = new Date(e.orden).toISOString()
    }

    if (fijado && comparar(e, fijado) < 0) continue
    if (e.clase === 'fija') {
      r.ultimo_conteo_fecha = e.fecha
      r.ultimo_conteo_orden = new Date(e.orden).toISOString()
      r.ultimo_conteo_diferencia = aves - Math.max(hembras, 0) - Math.max(machos, 0)
      fijado = e
      hembras = e.hembras
      machos = e.machos
    } else {
      hembras += e.hembras
      machos += e.machos
    }
  }

  r.hembras_actuales = Math.max(hembras, 0)
  r.machos_actuales = Math.max(machos, 0)
  r.saldo_hembras = hembras
  r.saldo_machos = machos
  r.sin_cuadrar = Math.max(-hembras, 0) + Math.max(-machos, 0)
  // SUPUESTO: muertas entre alojadas; salidas y separaciones no cambian el denominador.
  if (r.aves_alojadas != null && r.mortalidad_hembras_acumulada != null && r.mortalidad_machos_acumulada != null) {
    r.porcentaje_mortalidad_acumulada = FUNCIONES_CALCULO.porcentaje([r.mortalidad_hembras_acumulada + r.mortalidad_machos_acumulada, r.aves_alojadas])
  }
  return r
}
