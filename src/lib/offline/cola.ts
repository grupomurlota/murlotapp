import { db, type CapturaLocal } from './db'
import { dependeDe, parvadasSinCrear } from './dependencias'
import { intentarEnviar, reintentarAhora as reintentarMotor } from './sincronizar'

export type { CapturaLocal, EstadoCaptura, ResultadoEnvioCaptura } from './db'
export { esDe } from './db'
export { capturaAnterior, type ConsultaAnterior } from './anterior'
export { dependeDe, faltaCrear } from './dependencias'

/**
 * Cola de capturas sin señal (RF-CEN-04, CLAUDE.md regla 6).
 *
 * Toda captura se guarda primero en el celular (Dexie, tabla `capturas`) y después se intenta
 * enviar (`sincronizar.ts`). El `id` lo crea el celular (`crypto.randomUUID()`) y el servidor es
 * idempotente: guardar o encolar dos veces el mismo id nunca duplica.
 *
 * SUPUESTO: las capturas de rutina viven en su propia tabla `capturas` (con borrador, historial de
 * 7 días y resultado) en lugar de la tabla genérica `cola`, que queda para otros envíos del bloque 3.
 */

/** Campos que la pantalla no necesita llenar: los pone la cola. */
type CamposDeLaCola = 'estado' | 'intentos' | 'ultimoError' | 'ultimoIntento' | 'siguienteIntento' | 'resultado' | 'enviadaEn' | 'revision'

/** Lo que manda la pantalla al guardar o encolar (los campos de la cola son opcionales). */
export type CapturaNueva = Omit<CapturaLocal, CamposDeLaCola> & Partial<Pick<CapturaLocal, CamposDeLaCola>>

function mismoContenido(a: CapturaLocal, b: CapturaNueva): boolean {
  return (
    JSON.stringify(a.datos) === JSON.stringify(b.datos) &&
    JSON.stringify(a.camposActualizadosEn) === JSON.stringify(b.camposActualizadosEn) &&
    JSON.stringify(a.fotoIds) === JSON.stringify(b.fotoIds) &&
    a.tareaId === b.tareaId &&
    a.areaId === b.areaId &&
    a.parvadaId === b.parvadaId &&
    a.fecha === b.fecha &&
    a.plantillaId === b.plantillaId &&
    (a.autorId ?? null) === (b.autorId ?? null)
  )
}

function soloContenido(c: CapturaNueva): Omit<CapturaLocal, CamposDeLaCola> {
  return {
    id: c.id,
    tareaId: c.tareaId,
    centroId: c.centroId,
    plantillaId: c.plantillaId,
    plantillaVersion: c.plantillaVersion,
    plantillaCodigo: c.plantillaCodigo,
    fecha: c.fecha,
    areaId: c.areaId,
    parvadaId: c.parvadaId,
    datos: c.datos,
    camposActualizadosEn: c.camposActualizadosEn,
    fotoIds: [...c.fotoIds],
    autorId: c.autorId ?? null,
    capturadoEn: c.capturadoEn,
  }
}

/** Liga las fotos a la captura (para limpiar las huérfanas y saber de quién es cada una). */
async function ligarFotos(captura: Pick<CapturaLocal, 'id' | 'fotoIds'>): Promise<void> {
  for (const fotoId of captura.fotoIds) {
    const foto = await db.fotos.get(fotoId)
    if (foto && foto.colaId !== captura.id) await db.fotos.update(fotoId, { colaId: captura.id })
  }
}

function validar(c: CapturaNueva): void {
  if (!c.id || !c.centroId || !c.plantillaId || !c.fecha) {
    throw new Error('A la captura le falta el id, el centro, la rutina o la fecha.')
  }
}

/**
 * Guarda la captura como borrador (no se envía). Si ya estaba en la cola o enviada, vuelve a ser
 * borrador: se envía hasta que la pantalla llame a `encolarCaptura`.
 */
export async function guardarBorrador(c: CapturaNueva): Promise<void> {
  validar(c)
  await db.transaction('rw', [db.capturas, db.fotos], async () => {
    const actual = await db.capturas.get(c.id)
    await db.capturas.put({
      ...soloContenido(c),
      estado: 'borrador',
      intentos: actual?.intentos ?? 0,
      ultimoIntento: actual?.ultimoIntento,
      resultado: actual?.resultado,
      enviadaEn: actual?.enviadaEn,
      revision: (actual?.revision ?? 0) + 1,
    })
    await ligarFotos(c)
  })
}

/**
 * Pone la captura en la cola («pendiente») y, si hay señal, dispara un intento de envío.
 * Encolar dos veces lo mismo no duplica ni reenvía; si el contenido cambió (edición), se vuelve a
 * enviar con el mismo id y el servidor fusiona por campo (RF-CEN-05).
 */
export async function encolarCaptura(c: CapturaNueva): Promise<void> {
  validar(c)
  await db.transaction('rw', [db.capturas, db.fotos], () => ponerPendiente(c))
  // No se espera el envío: la pantalla sigue al instante (sin señal, la captura ya quedó guardada).
  void intentarEnviar()
}

/** Dentro de una transacción de `capturas` y `fotos`. */
async function ponerPendiente(c: CapturaNueva): Promise<void> {
  const actual = await db.capturas.get(c.id)
  if (actual && actual.estado !== 'borrador' && actual.estado !== 'error' && mismoContenido(actual, c)) return
  await db.capturas.put({
    ...soloContenido(c),
    estado: 'pendiente',
    intentos: 0,
    ultimoIntento: actual?.ultimoIntento,
    resultado: actual?.resultado,
    enviadaEn: actual?.enviadaEn,
    revision: (actual?.revision ?? 0) + 1,
  })
  await ligarFotos(c)
}

/**
 * Pone en la cola todas las capturas de un conteo de la bodega y borra su borrador, todo o nada: si una no se puede
 * guardar, no se guarda ninguna y el conteo sigue a medias. Un doble toque manda los mismos ids y no duplica.
 */
export async function encolarConteo(centroId: string, capturas: CapturaNueva[]): Promise<void> {
  if (capturas.length === 0) throw new Error('El conteo no tiene productos contados.')
  const autorId = capturas[0]?.autorId ?? null
  for (const c of capturas) {
    validar(c)
    if (c.centroId !== centroId || (c.autorId ?? null) !== autorId) throw new Error('El conteo trae capturas de otro centro o de otra persona.')
  }
  await db.transaction('rw', [db.capturas, db.fotos, db.conteos], async () => {
    for (const c of capturas) await ponerPendiente(c)
    await db.conteos.delete([centroId, autorId ?? ''])
  })
  void intentarEnviar()
}

/** Un borrador por id (no regresa capturas ya encoladas). */
export async function leerBorrador(id: string): Promise<CapturaLocal | undefined> {
  const c = await db.capturas.get(id)
  return c?.estado === 'borrador' ? c : undefined
}

/** Cualquier captura del celular por id (borrador, en cola, con error o enviada). */
export async function leerCapturaLocal(id: string): Promise<CapturaLocal | undefined> {
  return db.capturas.get(id)
}

/** Capturas del celular de una tarea (puede haber varias: por ejemplo, una por área), la más nueva primero. */
export async function listarCapturasDeTarea(tareaId: string): Promise<CapturaLocal[]> {
  const filas = await db.capturas.filter((c) => c.tareaId === tareaId).toArray()
  return filas.sort((a, b) => b.capturadoEn.localeCompare(a.capturadoEn))
}

/** Capturas del celular de una rutina, por su clave (R-04), en cualquier estado. */
export async function listarCapturasDeRutina(codigo: string): Promise<CapturaLocal[]> {
  return db.capturas.where('plantillaCodigo').equals(codigo).toArray()
}

/** Lo que falta por enviar (pendientes, enviando y con error), de la más antigua a la más nueva. */
export async function listarPendientes(): Promise<CapturaLocal[]> {
  const filas = await db.capturas.where('estado').anyOf('pendiente', 'enviando', 'error').toArray()
  return filas.sort((a, b) => a.capturadoEn.localeCompare(b.capturadoEn))
}

/** Borradores guardados en el celular, del más nuevo al más antiguo. */
export async function listarBorradores(centroId?: string): Promise<CapturaLocal[]> {
  const filas = await db.capturas.where('estado').equals('borrador').toArray()
  return filas.filter((c) => !centroId || c.centroId === centroId).sort((a, b) => b.capturadoEn.localeCompare(a.capturadoEn))
}

/** Capturas del celular de una fecha (cualquier estado): para el historial local y la pantalla Hoy. */
export async function listarCapturasDelDia(centroId: string, fecha: string): Promise<CapturaLocal[]> {
  return db.capturas
    .where('fecha')
    .equals(fecha)
    .filter((c) => c.centroId === centroId)
    .toArray()
}

/** Capturas del celular de varios días seguidos, los dos incluidos (cualquier estado). */
export async function listarCapturasEntre(centroId: string, desde: string, hasta: string): Promise<CapturaLocal[]> {
  return db.capturas
    .where('fecha')
    .between(desde, hasta, true, true)
    .filter((c) => c.centroId === centroId)
    .toArray()
}

/** Botón «Reintentar»: intenta ya todo lo pendiente, incluidas las capturas con error. */
export function reintentarAhora(): Promise<void> {
  return reintentarMotor()
}

/**
 * Capturas del celular que solo tienen sentido si llega esta separación: las de la parvada nueva y, en
 * cadena, las de las parvadas que se separaron de ella. Vacía si la parvada nueva ya existe en el servidor.
 * Lo que el servidor ya tiene no cuenta.
 */
export async function dependientesDe(id: string): Promise<CapturaLocal[]> {
  const sinCrear = await parvadasSinCrear()
  if (!sinCrear.has(id)) return []
  const candidatas = await db.capturas.filter((c) => c.id !== id && c.estado !== 'enviada' && !c.resultado).toArray()
  const encontradas = new Map<string, CapturaLocal>()
  const porRevisar = [id]
  for (let parvada = porRevisar.pop(); parvada; parvada = porRevisar.pop()) {
    for (const c of candidatas) {
      if (encontradas.has(c.id) || !dependeDe(c).includes(parvada)) continue
      encontradas.set(c.id, c)
      if (sinCrear.has(c.id)) porRevisar.push(c.id)
    }
  }
  return [...encontradas.values()]
}

/**
 * Borra una captura con sus fotos, si sigue en ese estado, y lo que depende de ella, todo o nada.
 * SUPUESTO: también se va lo que otra persona capturó de la parvada nueva en este celular; sin la separación,
 * el servidor nunca lo aceptaría.
 */
async function descartarSi(id: string, estado: 'borrador' | 'error'): Promise<void> {
  await db.transaction('rw', [db.capturas, db.fotos, db.parvadas], async () => {
    const c = await db.capturas.get(id)
    if (!c || c.estado !== estado) return
    const todas = [c, ...(await dependientesDe(id))]
    await db.capturas.bulkDelete(todas.map((x) => x.id))
    await db.fotos.bulkDelete(todas.flatMap((x) => x.fotoIds))
  })
}

/**
 * Borra un borrador y sus fotos (y lo que depende de él, ver `dependientesDe`). Una captura ya encolada o
 * enviada no se toca (no se pierde nada).
 */
export async function descartarBorrador(id: string): Promise<void> {
  await descartarSi(id, 'borrador')
}

/**
 * Borra una captura que el servidor rechazó (estado «error») y sus fotos, y lo que depende de ella. Para
 * cuando la persona decide no corregirla (por ejemplo, la capturó en el centro equivocado).
 */
export async function descartarConError(id: string): Promise<void> {
  await descartarSi(id, 'error')
}
