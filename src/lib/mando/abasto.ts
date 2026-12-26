/**
 * Mando → Abasto (RF-MAN-06): las cifras por centro las da la base (`abasto_de_la_red`, 0047); aquí se juntan por
 * producto, se dicen en palabras y se arma la lista para descargar. Nulo es «no se sabe» y nunca se lee como cero.
 */
import { enLista } from '../../components/trenteraConteo'
import { diasEntreFechas, fechaCorta } from '../dominio/fechas'
import type { CategoriaIncidencia, EstadoIncidencia } from '../dominio/incidencias'
import type { EtapaAlimento } from '../dominio/insumos'
import { cantidadConUnidad } from '../dominio/solicitudes'
import { KG_POR_UNIDAD } from '../routines/calcular'
import { fechaHoyMexico } from '../supabase/tipos'
import { textoCsv, type CeldaCsv } from './csv'

export type MotivoSinDato =
  | 'otra_unidad' | 'sin_conteo' | 'conteo_viejo' | 'sin_permiso' | 'sin_etapa' | 'varios_productos' | 'nadie_lo_come' | 'sin_aves' | 'aves_corregidas' | 'pocos_dias'
  | 'se_prepara' | 'un_conteo' | 'en_cero' | 'no_cuadra'

export interface CentroAbasto {
  id: string
  codigo: string
  nombre: string
  /** Nulo si no contó nada en los últimos cuatro meses. */
  ultimo_conteo: string | null
  /** Las que sirvió en los últimos 7 días y no tiene en su bodega. */
  etapas_sin_producto: EtapaAlimento[]
  /** Parvadas activas de las que no se sabe qué comen: ninguna bitácora en cuatro semanas. */
  parvadas_sin_bitacora: number
  /** Parvadas activas que entran en la cuenta y no tienen alimento anotado en la última semana. */
  parvadas_sin_alimento_reciente: number
}

/** Lo que Compras cambia, en un producto o en una vacuna. */
export interface AjusteAbasto {
  cantidad: number | null
  nota: string | null
  /** Ya sin lo que entró desde que se marcó. */
  en_camino: number | null
  en_camino_en: string | null
}

export interface ProductoAbasto extends AjusteAbasto {
  centro_id: string
  insumo_id: string
  nombre: string
  categoria: string
  unidad: string
  unidad_habitual: string | null
  conteo_fecha: string | null
  existencia: number | null
  /**
   * `aves`: las que hoy comen ese alimento; nulo en lo demás. `dias_estimados`: días desde el conteo en que faltó la
   * bitácora de una parvada; lo que comió se estimó. `diario_7`: el uso al paso de la última semana, solo si difiere más de 15%.
   */
  uso: { por: 'bitacoras' | 'conteos'; diario: number; aves: number | null; desde: string; hasta: string; dias_con_dato: number; dias: number; dias_estimados: number; diario_7: number | null } | null
  /** Para cuatro semanas. */
  necesita: number | null
  /** Lo que queda hoy, calculado. */
  disponible: number | null
  propuesta: number | null
  /** El centro lo contó después de que se marcó en camino: quizá ya está en ese conteo. */
  contado_despues: boolean
  /** Por qué no hay propuesta. */
  motivo: MotivoSinDato | null
}

export interface VacunaAbasto extends AjusteAbasto {
  centro_id: string
  vacuna: string
  nombre: string
  /** Aplicaciones: una por parvada y semana del plan. */
  dosis: number
  /** Aves por vacunar; nulo si a una parvada le faltan sus aves. */
  aves: number | null
  desde: string
  vencidas: number
}

export interface PedidoAbasto {
  id: string
  centro_id: string
  texto: string
  cantidad: string | null
  para_el: string | null
  prioridad: 'normal' | 'urgente'
  categoria: CategoriaIncidencia
  estado: EstadoIncidencia
  dias_abierta: number
}

export interface ClienteAbasto {
  solicitud_id: string
  folio: string
  estado: string
  fecha: string | null
  centro_id: string | null
  producto: string
  cantidad: number
  unidad: string
}

/** Nulo en vacunas, pedidos o clientes: el rol no lo ve. */
export interface AbastoRed {
  hoy: string
  /** Nombres que un centro escribió y no están ligados a un producto. */
  por_ligar: number
  centros: CentroAbasto[]
  productos: ProductoAbasto[]
  vacunas: VacunaAbasto[] | null
  pedidos: PedidoAbasto[] | null
  clientes: ClienteAbasto[] | null
}

/** Lo que hay que pedir: lo que puso Compras o, si no puso nada, la propuesta. Nulo si no se sabe. */
export const aPedir = (p: Pick<ProductoAbasto, 'cantidad' | 'propuesta'>): number | null => p.cantidad ?? p.propuesta

const TIPO: Record<string, string> = { alimento: 'Alimento', ingrediente: 'Ingrediente', empaque: 'Empaque' }
const ORDEN = Object.keys(TIPO)
const lugar = (categoria: string) => (ORDEN.includes(categoria) ? ORDEN.indexOf(categoria) : ORDEN.length)
const mil = (n: number) => Math.round(n * 1000) / 1000

export interface GrupoAbasto {
  insumo_id: string
  nombre: string
  categoria: string
  unidad: string
  /** Suma de los centros donde se sabe. */
  pedir: number
  /** Los bultos de cada centro, ya redondeados hacia arriba: no se parte un bulto entre dos centros. */
  bultos: string | null
  enCamino: number
  renglones: ProductoAbasto[]
  /** Los centros que lo manejan y donde no se sabe: no están en la suma. */
  sinDato: string[]
}

export interface Consolidado {
  pedir: GrupoAbasto[]
  noHaceFalta: GrupoAbasto[]
  /** Un renglón por producto y centro. */
  faltan: ProductoAbasto[]
}

export const nombresDeCentros = (datos: Pick<AbastoRed, 'centros'>): Map<string, string> => new Map(datos.centros.map((c) => [c.id, c.nombre]))

/** Por producto, de toda la red o de un centro. */
export function consolidar(datos: Pick<AbastoRed, 'centros' | 'productos'>, centroId: string | null): Consolidado {
  const nombres = nombresDeCentros(datos)
  const orden = new Map(datos.centros.map((c, i) => [c.id, i]))
  const suyos = datos.productos
    .filter((p) => nombres.has(p.centro_id) && (!centroId || p.centro_id === centroId))
    .sort((a, b) => lugar(a.categoria) - lugar(b.categoria) || a.nombre.localeCompare(b.nombre, 'es-MX') || orden.get(a.centro_id)! - orden.get(b.centro_id)!)
  const grupos = [...new Set(suyos.map((p) => p.insumo_id))].map((id): GrupoAbasto => {
    const todos = suyos.filter((p) => p.insumo_id === id)
    const renglones = todos.filter((p) => aPedir(p) !== null)
    const { nombre, categoria, unidad } = todos[0]!
    return {
      insumo_id: id, nombre, categoria, unidad, renglones,
      pedir: mil(renglones.reduce((s, p) => s + aPedir(p)!, 0)),
      bultos: sumarBultos(renglones),
      enCamino: mil(todos.reduce((s, p) => s + (p.en_camino ?? 0), 0)),
      sinDato: todos.filter((p) => aPedir(p) === null).map((p) => nombres.get(p.centro_id)!),
    }
  })
  return {
    pedir: grupos.filter((g) => g.pedir > 0),
    noHaceFalta: grupos.filter((g) => g.renglones.length > 0 && g.pedir === 0),
    faltan: suyos.filter((p) => aPedir(p) === null),
  }
}

/**
 * Centros a los que hoy les sobra ese producto, aun después de sus cuatro semanas. Es una sola cantidad para toda la
 * red: se dice una vez por producto, no en cada centro que lo pide.
 */
export function sobrantes(datos: Pick<AbastoRed, 'centros' | 'productos'>, insumoId: string): { centro: string; cantidad: number }[] {
  const nombres = nombresDeCentros(datos)
  return datos.productos.flatMap((o) => {
    if (o.insumo_id !== insumoId || o.motivo || o.disponible === null || o.necesita === null) return []
    const cantidad = Math.floor(o.disponible - o.necesita)
    return cantidad > 0 ? [{ centro: nombres.get(o.centro_id) ?? 'otro centro', cantidad }] : []
  })
}

/* ------------------------------------------------------------------------------------------
 * En palabras
 * ---------------------------------------------------------------------------------------- */

/** «1,240 kg», «1 pieza», «3.5 litros» */
export const conUnidad = (cantidad: number, unidad: string): string => cantidadConUnidad(cantidad, unidad)
const conUnDecimal = (cantidad: number, unidad: string) => conUnidad(Math.round(cantidad * 10) / 10, unidad)

/** Con cuántos kilos viene cada bulto; nulo si el producto no se compra por bulto. */
function bultoDe(p: Pick<ProductoAbasto, 'unidad' | 'unidad_habitual'>): number | null {
  const kilos = p.unidad === 'kg' ? KG_POR_UNIDAD[p.unidad_habitual ?? ''] : undefined
  return kilos && kilos > 1 ? kilos : null
}

function sumarBultos(renglones: readonly ProductoAbasto[]): string | null {
  const kilos = renglones[0] ? bultoDe(renglones[0]) : null
  if (!kilos) return null
  const bultos = renglones.reduce((s, p) => s + Math.ceil(mil(aPedir(p)! / kilos)), 0)
  return bultos > 0 ? `${conUnidad(bultos, 'bultos')} de ${kilos}` : null
}

/** «640 kg (16 bultos de 40)» */
export function textoPedir(cantidad: number, unidad: string, bultos: string | null): string {
  return `${conUnidad(cantidad, unidad)}${bultos ? ` (${bultos})` : ''}`
}
export const pedirDeCentro = (p: ProductoAbasto): string => textoPedir(aPedir(p)!, p.unidad, sumarBultos([p]))

/** «hoy», «ayer», «el 21 dic, hace 4 días» */
export function haceCuanto(fecha: string, hoy: string): string {
  const dias = diasEntreFechas(fecha, hoy)
  return dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : `el ${fechaCorta(fecha)}, hace ${dias} días`
}

/** «Usa 42 kg al día para 420 aves: 26 de 28 días con dato en sus bitácoras. Desde el conteo faltaron bitácoras en 2 días: lo que comieron se estimó.» */
export function textoUso(p: ProductoAbasto): string | null {
  if (!p.uso) return null
  const { por, diario, aves, desde, hasta, dias_con_dato, dias, dias_estimados, diario_7 } = p.uso
  const usa = `Usa ${conUnDecimal(diario, p.unidad)} al día`
  const estimado = dias_estimados > 0 ? ` Desde el conteo faltaron bitácoras en ${dias_estimados === 1 ? '1 día' : `${dias_estimados} días`}: lo que comieron se estimó.` : ''
  const ultima = diario_7 === null ? '' : ` Al paso de la última semana serían ${conUnDecimal(diario_7, p.unidad)} al día: revisa si hace falta pedir ${diario_7 > diario ? 'más' : 'menos'}.`
  return por === 'bitacoras'
    ? `${usa} para ${conUnidad(aves ?? 0, 'aves')}: ${dias_con_dato} de ${dias} días con dato en sus bitácoras.${ultima}${estimado}`
    : `${usa}, según sus conteos del ${fechaCorta(desde)} al ${fechaCorta(hasta)}: ${dias_con_dato} de ${dias} días con dato.`
}

/** Lo que la cuenta da por hecho. Va en la pantalla y en el papel. */
export const SUPONE_LO_MISMO = 'Supone que las próximas cuatro semanas serán como las últimas: si las aves están creciendo, hará falta más.'

/** «Hoy quedan unos 536 kg. Contado el 21 dic, hace 4 días.» */
export function textoQueda(p: ProductoAbasto, hoy: string): string | null {
  if (p.disponible === null || !p.conteo_fecha) return null
  return `${p.disponible > 0 ? `Hoy quedan unos ${conUnidad(Math.round(p.disponible), p.unidad)}` : 'Hoy ya no debe quedar'}. Contado ${haceCuanto(p.conteo_fecha, hoy)}.`
}

/** «En camino: 200 kg, desde el 22 dic.» */
export function textoEnCamino({ en_camino, en_camino_en }: AjusteAbasto, unidad: string): string | null {
  if (en_camino === null) return null
  return `En camino: ${conUnidad(en_camino, unidad)}${en_camino_en ? `, desde el ${fechaCorta(fechaHoyMexico(new Date(en_camino_en)))}` : ''}.`
}

/** «El centro lo contó el 24 dic, después de marcarlo: si ya llegó, puede estar en ese conteo.» */
export function textoQuizaLlego(p: ProductoAbasto): string | null {
  return p.contado_despues && p.en_camino !== null ? `El centro lo contó el ${fechaCorta(p.conteo_fecha)}, después de marcarlo: si ya llegó, puede estar en ese conteo.` : null
}

/** «A Prueba le sobran unos 300 kg y a Demo unos 50 kg. Alcanza una sola vez para toda la red: …» */
export function textoSobrantes(sobran: readonly { centro: string; cantidad: number }[], unidad: string): string | null {
  if (sobran.length === 0) return null
  const cuanto = sobran.map((s, i) => `${i === 0 ? 'A' : 'a'} ${s.centro} le sobran unos ${conUnidad(s.cantidad, unidad)}`)
  return `${enLista(cuanto)}, para repartir entre toda la red. Revisa si conviene moverlos antes de comprar.`
}

/** Qué falta para poder proponer. */
export function textoMotivo(p: ProductoAbasto, centro: string): string {
  switch (p.motivo) {
    case 'otra_unidad': return 'Se capturó en más de una unidad.'
    case 'sin_conteo': return `${centro} no lo ha contado en los últimos cuatro meses.`
    case 'conteo_viejo': return `El último conteo es del ${fechaCorta(p.conteo_fecha)}. Hace falta uno nuevo.`
    case 'sin_permiso': return 'Tu rol no ve cuánto alimento se sirve.'
    case 'sin_etapa': return 'Falta decir qué etapa lo come, en Administración → Productos.'
    case 'varios_productos': return 'Hay varios alimentos de la misma etapa y no se sabe cuál se sirvió.'
    case 'nadie_lo_come': return 'Según las bitácoras, ninguna parvada activa come este alimento.'
    case 'sin_aves': return `A una parvada que lo come le faltan sus aves. ${centro} tiene que contarla, o cerrarla si ya no está.`
    case 'aves_corregidas': return `${centro} acaba de corregir las aves de una parvada que lo come. Hacen falta 7 días de bitácoras con las aves corregidas.`
    case 'pocos_dias': return 'Hay menos de 7 días con bitácora en las últimas cuatro semanas, o ninguna reciente.'
    case 'se_prepara':
      return `Este centro cuenta ingredientes. Si prepara este alimento, pide los ingredientes; si lo compra, escribe cuánto. Cuatro semanas son ${conUnidad(p.necesita ?? 0, p.unidad)} y hay unos ${conUnidad(Math.round(p.disponible ?? 0), p.unidad)}.`
    case 'un_conteo': return 'Hacen falta dos conteos con una semana entre ellos.'
    case 'en_cero': return 'Se contó siempre en cero: no se sabe cuánto usa.'
    case 'no_cuadra': return 'El conteo subió y no hay una entrada registrada.'
    default: return 'Falta un dato para calcularlo.'
  }
}

/** Lo primero que se lee. `hayVacunas`: sin productos que pedir, todavía puede faltar comprar vacunas. */
export function fraseDeAbasto({ pedir, noHaceFalta, faltan }: Consolidado, hayVacunas: boolean): string {
  const sinDato = new Set(faltan.map((p) => p.insumo_id)).size
  const frases = [
    pedir.length > 0
      ? `Hay que pedir ${pedir.length === 1 ? '1 producto' : `${pedir.length} productos`} para las próximas cuatro semanas.`
      : noHaceFalta.length > 0
        ? 'No hace falta pedir nada para las próximas cuatro semanas.'
        : 'Todavía no hay datos para proponer una compra.',
    sinDato > 0 ? (sinDato === 1 ? 'A 1 le faltan datos.' : `A ${sinDato} les faltan datos.`) : '',
    pedir.length === 0 && hayVacunas ? 'Sí hay vacunas por aplicar.' : '',
  ]
  return frases.filter(Boolean).join(' ')
}

/** Lo que no entra en la propuesta y por qué, un renglón por tema. */
export function avisosDeCentros(centros: readonly CentroAbasto[]): string[] {
  const sinContar = centros.filter((c) => !c.ultimo_conteo).map((c) => c.nombre)
  return [
    ...(sinContar.length > 0
      ? [`${enLista(sinContar)} ${sinContar.length === 1 ? 'no ha contado su bodega en los últimos cuatro meses: no entra' : 'no han contado su bodega en los últimos cuatro meses: no entran'} en la propuesta.`]
      : []),
    ...centros
      .filter((c) => c.etapas_sin_producto.length > 0)
      .map((c) => `${c.nombre} sirve alimento de ${enLista(c.etapas_sin_producto)} y no lo tiene en su bodega.`),
    ...centros
      .filter((c) => c.parvadas_sin_bitacora > 0)
      .map((c) => `${c.nombre} tiene ${c.parvadas_sin_bitacora === 1 ? '1 parvada activa' : `${c.parvadas_sin_bitacora} parvadas activas`} sin bitácoras en cuatro semanas: su alimento no entra en la propuesta.`),
    ...centros
      .filter((c) => c.parvadas_sin_alimento_reciente > 0)
      .map((c) => {
        const una = c.parvadas_sin_alimento_reciente === 1
        return `${c.nombre} tiene ${una ? '1 parvada activa' : `${c.parvadas_sin_alimento_reciente} parvadas activas`} sin alimento anotado en la última semana. Sus aves siguen en la cuenta: ${una ? 'si ya no está, hay que cerrarla' : 'si ya no están, hay que cerrarlas'}.`
      }),
  ]
}

/** «Alimento», «Ingrediente», «Empaque» u «Otro» */
export const tipoDe = (categoria: string): string => TIPO[categoria] ?? 'Otro'

/* ------------------------------------------------------------------------------------------
 * Para descargar
 * ---------------------------------------------------------------------------------------- */

const COLUMNAS = [
  'Tipo', 'Producto', 'Centro', 'A pedir', 'Unidad', 'Propuesta de la app', 'En camino', 'Hay hoy', 'Contado el', 'Uso por día', 'Días con dato', 'De cuántos días', 'Aves por vacunar', 'Nota', 'Qué falta',
]

/** Un renglón por centro y, si es toda la red, uno que suma. Lo que no se sabe va vacío, nunca en cero. Sin montos. */
export function csvDeAbasto(datos: AbastoRed, centroId: string | null): string {
  const nombres = nombresDeCentros(datos)
  const { pedir, noHaceFalta, faltan } = consolidar(datos, centroId)
  const grupos = new Map([...pedir, ...noHaceFalta].map((g) => [g.insumo_id, g]))
  const filas: CeldaCsv[][] = [COLUMNAS]
  const orden = [...pedir, ...noHaceFalta, ...faltan].map((x) => x.insumo_id)
  for (const id of new Set(orden)) {
    const grupo = grupos.get(id)
    const suyos = [...(grupo?.renglones ?? []), ...faltan.filter((p) => p.insumo_id === id)]
    for (const p of suyos) {
      const centro = nombres.get(p.centro_id)!
      filas.push([
        tipoDe(p.categoria), p.nombre, centro, aPedir(p), p.unidad, p.propuesta, p.en_camino, p.disponible, p.conteo_fecha,
        p.uso?.diario ?? null, p.uso?.dias_con_dato ?? null, p.uso?.dias ?? null, null, p.nota, p.motivo ? textoMotivo(p, centro) : null,
      ])
    }
    if (centroId) continue
    const { categoria, nombre, unidad } = suyos[0]!
    const enCamino = mil(suyos.reduce((s, p) => s + (p.en_camino ?? 0), 0))
    filas.push([
      tipoDe(categoria), nombre, 'Toda la red', grupo?.pedir ?? null, unidad, null, enCamino > 0 ? enCamino : null, null, null, null, null, null, null, null,
      grupo && grupo.sinDato.length > 0 ? `Sin contar a ${enLista(grupo.sinDato)}` : null,
    ])
  }
  for (const v of (datos.vacunas ?? []).filter((x) => !centroId || x.centro_id === centroId))
    filas.push([
      'Vacuna', v.nombre, nombres.get(v.centro_id) ?? null, v.cantidad, 'frascos', null, v.en_camino, null, null, null, null, null, v.aves, v.nota,
      [v.cantidad === null ? 'Frascos: por definir con el MVZ' : '', v.aves === null ? 'Falta saber cuántas aves hay' : ''].filter(Boolean).join('. ') || null,
    ])
  return textoCsv(filas)
}

/** «Lista de compra, 25 dic» o «Lista de compra, Veranda, 25 dic» */
export function tituloDeLista(datos: AbastoRed, centroId: string | null): string {
  return ['Lista de compra', centroId ? nombresDeCentros(datos).get(centroId) : null, fechaCorta(datos.hoy)].filter(Boolean).join(', ')
}
