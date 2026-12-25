import { aplicarEventos, comparar, eventosDeCaptura, fechaEfectiva, momento, resumenInicial, type CapturaParaAves, type EventoAves } from '../dominio/aves'
import { estadoSinAplicar, seAplaza } from '../dominio/vacunas'
import { aNumero } from '../routines/calcular'
import type { ValorCampo } from '../routines/tipos'
import { fechaHoyMexico, type Parvada } from '../supabase/tipos'
import type { CatalogoCentro } from './cache'
import { db, esDe, type CapturaLocal } from './db'
import type { AvesParvada, MovimientoParvada, Operacion, VacunaCalendario } from './operacion'

/**
 * Lo que la persona acaba de capturar, puesto encima de lo último descargado (RF-CEN-08): la parvada que
 * separó, el corral al que la movió, la que cerró, la vacuna que aplazó y las aves que quedan. Se calcula cada vez que se lee; lo
 * descargado nunca se modifica.
 *
 * - Cuenta lo que está por enviar o con error, y lo que se terminó de enviar después de empezar la última descarga. Eso
 *   se sabe por una lista y no por la hora: el reloj del celular puede corregirse entre una cosa y otra.
 * - Un movimiento que ya vino en la descarga no se aplica otra vez (la respuesta pudo perderse); una bitácora
 *   se reconoce por su fecha. Si vino una, también las que se enviaron antes que ella.
 * - Una anulación deshace el movimiento descargado. Si el servidor la rechaza, el movimiento sigue valiendo.
 */

/** Rutinas que cambian las aves de una parvada. */
const RUTINAS_DE_AVES: readonly string[] = ['R-01', 'R-02', 'R-07']

/** Las que se ponen encima de lo descargado: esas y la que aplaza o aclara una vacuna. */
export const RUTINAS_CON_CAPA: readonly string[] = [...RUTINAS_DE_AVES, 'R-27']

const texto = (valor: unknown): string | null => (typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null)

/** Un envío confirmado. Si la captura se corrige y se envía otra vez, es otro. */
const marcaDeEnvio = (c: CapturaLocal): string => `${c.id}|${c.enviadaEn ?? ''}`

/** Los envíos confirmados del centro que van en una capa. Se leen antes de descargar: todos vienen en esa descarga. */
export async function marcasDeEnvio(centroId: string): Promise<string[]> {
  const capturas = await db.capturas.where('estado').equals('enviada').toArray()
  return capturas.filter((c) => c.centroId === centroId && RUTINAS_CON_CAPA.includes(c.plantillaCodigo)).map(marcaDeEnvio)
}

type Descarga = Pick<Operacion, 'sincronizadoEn' | 'enviadas'>

/** ¿Puede faltar en esa descarga? Las de una versión anterior no traen la lista: se compara la hora. */
function puedeFaltar(c: CapturaLocal, { sincronizadoEn, enviadas }: Descarga): boolean {
  if (c.estado !== 'enviada' || !sincronizadoEn) return true
  return enviadas ? !enviadas.includes(marcaDeEnvio(c)) : (c.enviadaEn ?? '') >= sincronizadoEn
}

/** Lo ya enviado que puede faltar en esa descarga, en un texto que solo cambia si cambian los envíos. Vacío si no falta nada. */
export function enviadoSinDescargar(capturas: readonly CapturaLocal[], descarga: Descarga): string {
  return capturas.filter((c) => c.estado === 'enviada' && puedeFaltar(c, descarga)).map(marcaDeEnvio).sort().join()
}

/** Anulada en el celular y no rechazada por el servidor. */
const anula = (c: CapturaLocal): boolean => c.datos.anulado === true && c.estado !== 'error'

const paraAves = (c: CapturaLocal): CapturaParaAves => ({
  id: c.id, codigo: c.plantillaCodigo, fecha: c.fecha, capturadoEn: c.capturadoEn, parvadaId: c.parvadaId, datos: c.datos,
})

/** La captura como la daría la lista de movimientos descargada. */
function movimientoDe(c: CapturaLocal): MovimientoParvada {
  const { datos } = c
  const numero = (campo: string) => aNumero(datos[campo] as ValorCampo)
  return {
    id: c.id,
    parvada_id: c.parvadaId ?? texto(datos.parvada),
    fecha: fechaEfectiva(paraAves(c)),
    capturado_en: c.capturadoEn,
    // Lo que el servidor todavía no tiene se captura ahí por primera vez con esta hora.
    capturado_inicial_en: c.capturadoEn,
    tipo: texto(datos.tipo),
    de_area_id: texto(datos.de_corral),
    a_area_id: texto(datos.a_corral),
    aves: numero('aves'),
    hembras: numero('hembras'),
    machos: numero('machos'),
    cliente_granja: texto(datos.cliente_granja),
    parvada_destino_id: texto(datos.parvada_destino),
    centro_destino_id: texto(datos.centro_destino),
    motivo: texto(datos.motivo),
    anulado: false,
    diferencia: null,
    plantilla_id: c.plantillaId,
    plantilla_version: c.plantillaVersion,
    area_id: c.areaId,
    fecha_captura: c.fecha,
    ...(c.estado === 'enviada' ? {} : { sinEnviar: true }),
  }
}

const horaDe = (m: MovimientoParvada): string => m.capturado_inicial_en ?? m.capturado_en ?? `${m.fecha}T00:00:00-06:00`

function eventosDe(m: MovimientoParvada): EventoAves[] {
  const datos = { tipo: m.tipo, hembras: m.hembras, machos: m.machos, aves: m.aves, parvada_destino: m.parvada_destino_id }
  return eventosDeCaptura({ id: m.id, codigo: 'R-07', fecha: m.fecha, capturadoEn: horaDe(m), parvadaId: m.parvada_id, datos })
}

/** Con cuántas aves nace la parvada nueva: la misma cuenta que se le resta a la de origen. */
function avesSeparadas(m: MovimientoParvada): Pick<Parvada, 'hembras_iniciales' | 'machos_iniciales'> {
  const e = eventosDe(m)[0]
  return { hembras_iniciales: 0 - (e?.hembras ?? 0), machos_iniciales: 0 - (e?.machos ?? 0) }
}

/** El último movimiento vigente de la parvada que cumple, en el orden del libro. */
function ultimoVigente(movimientos: readonly MovimientoParvada[], parvadaId: string, cumple: (m: MovimientoParvada) => boolean): MovimientoParvada | undefined {
  const lugar = (m: MovimientoParvada) => ({ fecha: m.fecha, orden: Date.parse(horaDe(m)) })
  return movimientos
    .filter((m) => m.parvada_id === parvadaId && !m.anulado && cumple(m))
    .reduce<MovimientoParvada | undefined>((a, m) => (a && (comparar(lugar(a), lugar(m)) || (a.id < m.id ? -1 : 1)) > 0 ? a : m), undefined)
}

const mueve = (m: MovimientoParvada): boolean => (m.tipo === 'traslado' || m.tipo === 'sexado') && !!m.a_area_id

/**
 * Las aves de una parvada con lo del celular. `aproximado`: solo el servidor sabe el número, porque hay algo
 * posterior al conteo que aquí no se ve completo o porque se anuló lo que fijaba las aves. `vigentes`: los
 * movimientos descargados que siguen contando.
 */
function conLoLocal(
  base: AvesParvada,
  nuevos: readonly EventoAves[],
  anulados: readonly EventoAves[],
  regresa: ReadonlySet<string>,
  vigentes: readonly MovimientoParvada[],
): AvesParvada {
  const propios = nuevos.filter((e) => e.parvadaId === base.parvada_id)
  const deshechos = anulados.filter((e) => e.parvadaId === base.parvada_id)
  if (propios.length + deshechos.length === 0) return base

  let r = base
  let fijado = momento(base.ultimo_conteo_fecha, base.ultimo_conteo_orden)
  let aproximado = false
  if (deshechos.some((e) => e.clase === 'fija' && (!fijado || comparar(e, fijado) >= 0))) {
    // SUPUESTO: se sigue mostrando el número que había; cuántas eran antes del conteo solo lo sabe el servidor.
    aproximado = true
    const previo = ultimoVigente(vigentes, base.parvada_id, (m) => eventosDe(m).some((e) => e.clase === 'fija'))
    const orden = previo ? new Date(eventosDe(previo)[0]!.orden).toISOString() : null
    fijado = momento(previo?.fecha, orden)
    r = { ...r, ultimo_conteo_fecha: previo?.fecha ?? null, ultimo_conteo_orden: orden, ultimo_conteo_diferencia: previo?.diferencia ?? null }
  }
  // Ya sin el conteo o cierre anulado: lo que se anuló antes de él también regresa sus aves, salvo lo anterior al
  // conteo que queda.
  const alReves = deshechos.filter((e) => e.clase !== 'fija').map((e) => ({ ...e, hembras: 0 - e.hembras, machos: 0 - e.machos }))
  r = aplicarEventos(r, alReves, { regresa })
  const conteo = propios.filter((e) => e.clase === 'fija').reduce<EventoAves | null>((a, e) => (a && comparar(a, e) > 0 ? a : e), null)
  if (conteo && (!fijado || comparar(conteo, fijado) >= 0)) {
    const ultimo = momento(base.ultimo_evento_fecha, base.ultimo_evento_orden)
    aproximado = ultimo !== null && comparar(conteo, ultimo) < 0
  }
  r = aplicarEventos(r, propios, { regresa })
  return aproximado ? { ...r, aproximado: true } : r
}

/** Las parvadas del centro con lo separado, cerrado, movido y anulado en el celular. */
function parvadasConCapas(catalogo: CatalogoCentro, capturas: readonly CapturaLocal[], conocidos: readonly MovimientoParvada[]): Parvada[] {
  const movimientos = [...conocidos]
  const porSeparar: { captura: CapturaLocal; m: MovimientoParvada }[] = []
  const quitadas = new Set<string>()
  const conCierre = new Set<string>()
  /** Parvada → el traslado que se le anuló, si fue eso. */
  const conTraslado = new Map<string, MovimientoParvada | null>()

  for (const captura of capturas) {
    if (captura.plantillaCodigo !== 'R-07' || !puedeFaltar(captura, catalogo)) continue
    let m = movimientos.find((x) => x.id === captura.id)
    if (!m) {
      m = { ...movimientoDe(captura), anulado: anula(captura) }
      movimientos.push(m)
    }
    if (m.tipo === 'separar') {
      if (m.anulado) quitadas.add(m.id)
      else porSeparar.push({ captura, m })
    } else if (m.tipo === 'cierre' && m.parvada_id) conCierre.add(m.parvada_id)
    else if (mueve(m) && m.parvada_id) conTraslado.set(m.parvada_id, m.anulado ? m : (conTraslado.get(m.parvada_id) ?? null))
  }

  const parvadas = new Map(catalogo.parvadas.filter((p) => !quitadas.has(p.id)).map((p) => [p.id, p]))
  // Una separación de otra separación espera a que exista su origen, sin importar cuál se capturó primero.
  let faltan = porSeparar.filter(({ m }) => !parvadas.has(m.id))
  for (let antes = -1; faltan.length > 0 && faltan.length !== antes; ) {
    antes = faltan.length
    faltan = faltan.filter(({ captura, m }) => {
      const origen = parvadas.get(m.parvada_id ?? '')
      if (!origen) return true
      parvadas.set(m.id, parvadaSeparada(captura, m, origen, new Set([...parvadas.values()].map((p) => p.codigo)), catalogo))
      return false
    })
  }

  for (const id of conCierre) {
    const p = parvadas.get(id)
    if (!p) continue
    const cierre = ultimoVigente(movimientos, id, (m) => m.tipo === 'cierre')
    if (cierre) parvadas.set(id, { ...p, activa: false, cerrada_en: cierre.fecha, motivo_cierre: cierre.motivo ?? null })
    else if (p.cerrada_en) parvadas.set(id, { ...p, activa: true, cerrada_en: null, motivo_cierre: null })
  }
  for (const [id, quitado] of conTraslado) {
    const p = parvadas.get(id)
    if (!p) continue
    const existe = (a: string | null | undefined) => (a && catalogo.areas.some((x) => x.id === a) ? a : null)
    const area =
      existe(ultimoVigente(movimientos, id, mueve)?.a_area_id) ??
      // Sin otro traslado, regresa al corral con el que se separó o a aquel de donde salió.
      (quitado ? (existe(movimientos.find((m) => m.id === id && m.tipo === 'separar')?.a_area_id) ?? existe(quitado.de_area_id)) : null)
    if (area) parvadas.set(id, { ...p, area_id: area })
  }
  return [...parvadas.values()]
}

/** La parvada nueva como la va a crear el servidor. Su id es el de la captura que la separó. */
function parvadaSeparada(c: CapturaLocal, m: MovimientoParvada, origen: Parvada, ocupados: ReadonlySet<string>, catalogo: CatalogoCentro): Parvada {
  const base = texto(c.datos.codigo_nuevo) ?? `${origen.codigo}-B`
  let codigo = base
  for (let n = 2; ocupados.has(codigo); n += 1) codigo = `${base}-${n}`
  return {
    id: m.id,
    centro_id: origen.centro_id,
    area_id: catalogo.areas.some((a) => a.id === m.a_area_id) ? m.a_area_id : origen.area_id,
    linea_id: origen.linea_id,
    codigo,
    lote_origen: origen.lote_origen,
    fecha_nacimiento: origen.fecha_nacimiento,
    ...avesSeparadas(m),
    etapa: origen.etapa,
    destino: origen.destino,
    activa: true,
    origen_parvada_id: origen.id,
    fecha_alta: m.fecha,
    // Con esto, los días anteriores a la separación no cuentan como faltantes de la nueva.
    creado_en: c.capturadoEn,
  }
}

/** La dosis con lo último que se decidió de ella en este celular (R-27; `decisiones`, la más reciente primero). Una registrada con R-05 no cambia. */
function conDecision(v: VacunaCalendario, decisiones: readonly CapturaLocal[], hoy: string): VacunaCalendario {
  if (v.estado === 'aplicada' && !v.declarada) return v
  const ultima = decisiones.find(
    ({ datos: d }) => d.parvada === v.parvada_id && d.vacuna === v.vacuna && aNumero(d.semana_plan as ValorCampo) === v.semana_edad,
  )
  if (!ultima) return v
  const { decision, nueva_fecha, fecha_aplicacion, motivo, nota } = ultima.datos
  const nueva = texto(nueva_fecha)
  if (decision === 'aplazada' && nueva && seAplaza(nueva, ultima.fecha)) {
    return {
      ...v, fecha_efectiva: nueva, fecha_aplicada: null, declarada: false, estado: estadoSinAplicar(nueva, hoy),
      aplazada_motivo: texto(motivo), aplazada_nota: texto(nota),
    }
  }
  const aplicada = texto(fecha_aplicacion)
  // La base compara con el día en que se capturó, aunque la captura sea de un día anterior.
  if (decision === 'ya_aplicada' && aplicada && aplicada <= hoy) return { ...v, fecha_aplicada: aplicada, declarada: true, estado: 'aplicada' }
  return v
}

/**
 * Catálogo y operación con lo que la persona capturó en este celular y el servidor todavía no confirma. Si no hay
 * nada que aplicar, regresa los mismos objetos.
 *
 * `sinCaptura`: la que se está corrigiendo; sus aves no se comparan contra ella misma.
 */
export function aplicarCapasLocales(
  catalogo: CatalogoCentro,
  operacion: Operacion,
  capturas: readonly CapturaLocal[],
  personaId: string | null | undefined,
  { sinCaptura, hoy = fechaHoyMexico() }: { sinCaptura?: string; hoy?: string } = {},
): { catalogo: CatalogoCentro; operacion: Operacion } {
  const propias = capturas
    .filter(
      (c) =>
        c.centroId === catalogo.centroId &&
        c.id !== sinCaptura &&
        c.estado !== 'borrador' &&
        RUTINAS_CON_CAPA.includes(c.plantillaCodigo) &&
        esDe(c, personaId) &&
        (puedeFaltar(c, operacion) || puedeFaltar(c, catalogo)),
    )
    .sort((a, b) => a.capturadoEn.localeCompare(b.capturadoEn))
  if (propias.length === 0) return { catalogo, operacion }

  const descargados = new Map(operacion.movimientos.map((m) => [m.id, m]))
  const ultimaBitacora = new Map(operacion.aves.map((a) => [a.parvada_id, a.ultima_bitacora?.slice(0, 10)]))
  // Cuándo se envió la bitácora de este celular que ya vino en la descarga: las enviadas antes también vinieron.
  const recibidaHasta = new Map<string, string>()
  for (const c of propias) {
    if (c.estado !== 'enviada' || !c.enviadaEn || c.plantillaCodigo === 'R-07') continue
    for (const e of eventosDeCaptura(paraAves(c))) {
      if (ultimaBitacora.get(e.parvadaId) === e.fecha) recibidaHasta.set(e.parvadaId, c.enviadaEn)
    }
  }
  const yaVino = (c: CapturaLocal, e: EventoAves): boolean =>
    ultimaBitacora.get(e.parvadaId) === e.fecha || (c.estado === 'enviada' && (c.enviadaEn ?? '') <= (recibidaHasta.get(e.parvadaId) ?? ''))
  const nuevos: MovimientoParvada[] = []
  const anulados = new Map<string, MovimientoParvada>()
  /** Llegaron al servidor después de la descarga y ya se anularon: solo se quedan en la lista. */
  const sinContar: MovimientoParvada[] = []
  const eventos: EventoAves[] = []
  for (const c of propias) {
    if (!puedeFaltar(c, operacion)) continue
    if (c.plantillaCodigo !== 'R-07') {
      eventos.push(...eventosDeCaptura(paraAves(c)).filter((e) => !yaVino(c, e)))
      continue
    }
    const m = descargados.get(c.id)
    if (!anula(c)) {
      if (!m) nuevos.push(movimientoDe(c))
    } else if (m && !m.anulado) {
      anulados.set(m.id, { ...m, anulado: true, ...(c.estado === 'enviada' ? {} : { sinEnviar: true }) })
    } else if (!m && c.resultado) {
      sinContar.push({ ...movimientoDe(c), anulado: true })
    }
  }

  const movimientos =
    nuevos.length + anulados.size + sinContar.length === 0
      ? operacion.movimientos
      : [...[...nuevos, ...sinContar].reverse(), ...operacion.movimientos.map((m) => anulados.get(m.id) ?? m)]
  const parvadas = parvadasConCapas(catalogo, propias, movimientos)

  // Las aves que se juntan con una parvada de la que descienden ya estaban alojadas en ella.
  const origenes = new Map<string, string | null | undefined>([...catalogo.parvadas, ...parvadas].map((p) => [p.id, p.origen_parvada_id]))
  const regresa = new Set<string>()
  for (const m of [...nuevos, ...anulados.values()]) {
    if (m.tipo !== 'juntar') continue
    const vistas = new Set<string>()
    for (let id = origenes.get(m.parvada_id ?? ''); id && !vistas.has(id); id = origenes.get(id)) {
      vistas.add(id)
      if (id === m.parvada_destino_id) regresa.add(m.id)
    }
  }

  const aves = operacion.aves.filter((a) => anulados.get(a.parvada_id)?.tipo !== 'separar')
  for (const m of nuevos) {
    if (m.tipo === 'separar' && !aves.some((a) => a.parvada_id === m.id)) aves.push(resumenInicial({ id: m.id, ...avesSeparadas(m) }))
  }
  eventos.push(...nuevos.flatMap(eventosDe))
  const deshechos = [...anulados.values()].flatMap(eventosDe)
  const vigentes = operacion.movimientos.filter((m) => !m.anulado && !anulados.has(m.id))

  // El calendario solo trae parvadas activas: las que aquí se cerraron o se quitaron ya no piden vacunas.
  const activas = new Set(parvadas.filter((p) => p.activa).map((p) => p.id))
  const yaNo = new Set([...catalogo.parvadas, ...parvadas].filter((p) => !activas.has(p.id)).map((p) => p.id))
  const decisiones = propias.filter((c) => c.plantillaCodigo === 'R-27' && c.estado !== 'error' && puedeFaltar(c, operacion)).reverse()
  let calendario = decisiones.length === 0 ? operacion.calendario : operacion.calendario.map((v) => conDecision(v, decisiones, hoy))
  // La recién separada hereda el de su origen, como en la base. Lo que se le aplicó al origen después de separarla, a
  // la nueva le falta.
  for (const p of parvadas) {
    if (catalogo.parvadas.some((x) => x.id === p.id) || calendario.some((v) => v.parvada_id === p.id)) continue
    const heredado = calendario.filter((v) => v.parvada_id === p.origen_parvada_id).map((v) => {
      const suya = { ...v, parvada_id: p.id, parvada_codigo: p.codigo }
      if ((v.fecha_aplicada ?? '') <= (p.fecha_alta ?? '')) return suya
      return { ...suya, fecha_aplicada: null, declarada: false, estado: estadoSinAplicar(v.fecha_efectiva ?? v.fecha_programada, hoy) }
    })
    if (heredado.length > 0) calendario = [...calendario, ...heredado]
  }

  return {
    catalogo: { ...catalogo, parvadas },
    operacion: {
      ...operacion,
      movimientos,
      aves: aves.map((a) => conLoLocal(a, eventos, deshechos, regresa, vigentes)),
      calendario: yaNo.size === 0 ? calendario : calendario.filter((v) => !yaNo.has(v.parvada_id)),
    },
  }
}
