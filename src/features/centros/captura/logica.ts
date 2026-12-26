/**
 * Lógica pura de la pantalla de captura (sin React ni Dexie): pasos, campos fijos, mensajes,
 * guía de fotos y datos listos para guardar.
 */
import { aNumero, calcularCampos } from '../../../lib/routines/calcular'
import type { PasoPedido } from '../../../lib/dominio/incubacion'
import { buscarInsumo, unidadesDe, type Insumo, type InsumoNombre } from '../../../lib/dominio/insumos'
import type { Campo, OpcionCampo, Plantilla, Problema, ValorCampo, ValoresCaptura, Validacion } from '../../../lib/routines/tipos'
import { campoVisible } from '../../../lib/routines/validar'
import type { CodigoCentro } from '../../../lib/routines/tipos'
import type { CapturaLocal } from '../../../lib/offline/db'
import type { RolApp } from '../../../lib/supabase/roles'
import type { CampoPlantillaFila, PlantillaRutinaFila } from '../../../lib/supabase/tipos'

/** Paso sintético para elegir área o parvada cuando la plantilla no trae ese campo. */
export const CAMPO_LUGAR_AREA = '_area'
export const CAMPO_LUGAR_PARVADA = '_parvada'

/** Nombre del paso de los campos que no traen `paso`. */
const PASO_SIN_NOMBRE = 'Datos'

function aOpciones(opciones: CampoPlantillaFila['opciones']): OpcionCampo[] | undefined {
  if (!Array.isArray(opciones)) return undefined
  return opciones.map((o) => (typeof o === 'string' ? { valor: o, etiqueta: o } : o))
}

/**
 * Convierte la fila de `plantillas_rutina` (como viene de la base y se guarda en el celular) al tipo
 * del motor (`validarCaptura`, `calcularCampos`). Las opciones sueltas («Sí») se vuelven `{ valor, etiqueta }`.
 */
export function aPlantillaMotor(fila: PlantillaRutinaFila): Plantilla {
  return {
    codigo: fila.codigo,
    version: fila.version,
    vigente: fila.vigente,
    nombre: fila.nombre,
    modulo: fila.modulo,
    centros: (Array.isArray(fila.centros) ? fila.centros : []) as CodigoCentro[],
    frecuencia: fila.frecuencia,
    frecuenciaTexto: fila.frecuencia_texto,
    por: fila.por,
    quienCaptura: fila.quien_captura,
    rolesCaptura: (Array.isArray(fila.roles_captura) ? fila.roles_captura : []) as RolApp[],
    campos: (Array.isArray(fila.campos) ? fila.campos : []).map((c) => ({
      ...(c as unknown as Campo),
      opciones: aOpciones(c.opciones),
    })),
    validaciones: (Array.isArray(fila.validaciones) ? fila.validaciones : []) as Validacion[],
    foto: fila.foto,
    sop: fila.sop,
    indicador: fila.indicador,
    fase: fila.fase,
  }
}

/**
 * ¿La captura va a otra tabla (montos de caja chica en `finanzas`)? Esas rutinas no se guardan en la
 * captura general (CLAUDE.md, regla 1).
 */
export function vaAFinanzas(fila: PlantillaRutinaFila): boolean {
  const destinos = [(fila as { destino?: unknown }).destino, ...(fila.campos ?? []).map((c) => (c as { destino?: unknown }).destino)]
  return destinos.some((d) => typeof d === 'string' && d.startsWith('finanzas'))
}

export interface Lugar {
  areaId: string | null
  parvadaId: string | null
}

/**
 * Campos que la app llena sola con la tarea (la parvada o el área de una rutina de hoy). Se
 * muestran como dato fijo arriba del formulario, no como pregunta.
 */
export function valoresFijos(plantilla: Plantilla, lugar: Lugar): ValoresCaptura {
  const fijos: ValoresCaptura = {}
  const parvada = campoParvada(plantilla)
  const area = plantilla.campos.find((c) => c.tipo === 'area')
  if (parvada && lugar.parvadaId) fijos[parvada.id] = lugar.parvadaId
  if (area && lugar.areaId) fijos[area.id] = lugar.areaId
  return fijos
}

/** Lo que la app ya sabe de los campos con `llenaLaApp` de esta plantilla. Lo vacío se queda fuera: eso sí se pregunta. */
export function valoresDeLaApp(plantilla: Pick<Plantilla, 'campos'>, valoresApp: ValoresCaptura = {}): ValoresCaptura {
  const suyos = plantilla.campos.filter((c) => c.llenaLaApp && !vacio(valoresApp[c.id]))
  return valoresDesdeDatos(Object.fromEntries(suyos.map((c) => [c.id, valoresApp[c.id]])))
}

/**
 * Plantilla con el paso «Lugar» al principio cuando es por área o por parvada, no trae el campo y la
 * tarea no lo fija (rutinas por evento). SUPUESTO: el lugar elegido viaja en `areaId`/`parvadaId`
 * de la captura, no en `datos`.
 */
export function conPasoLugar(plantilla: Plantilla, lugar: Lugar): Plantilla {
  const tipo = plantilla.por === 'parvada' ? 'parvada' : plantilla.por === 'area' ? 'area' : null
  if (!tipo) return plantilla
  if (plantilla.campos.some((c) => c.tipo === tipo)) return plantilla
  if ((tipo === 'parvada' && lugar.parvadaId) || (tipo === 'area' && lugar.areaId)) return plantilla
  const campo: Campo = {
    id: tipo === 'parvada' ? CAMPO_LUGAR_PARVADA : CAMPO_LUGAR_AREA,
    etiqueta: tipo === 'parvada' ? '¿De qué parvada?' : '¿En qué área?',
    tipo,
    obligatorio: true,
    paso: 'Lugar',
  }
  return { ...plantilla, campos: [campo, ...plantilla.campos] }
}

/**
 * ¿La persona elige el área o la parvada? (La tarea no la fija.) Entonces la rutina puede llevar varias
 * capturas el mismo día, cada una con su propio id.
 */
export function eligeLugar(plantilla: Plantilla, lugar: Lugar): boolean {
  return !lugar.areaId && !lugar.parvadaId && conPasoLugar(plantilla, lugar).campos.some((c) => c.tipo === 'area' || c.tipo === 'parvada')
}

/**
 * Lo que se abre al volver a una rutina con varias capturas: primero la que no se pudo enviar (es la que
 * anuncia Hoy) y luego la que quedó a medias.
 */
export function capturaPorTerminar(lista: readonly CapturaLocal[]): CapturaLocal | null {
  return lista.find((c) => c.estado === 'error') ?? lista.find((c) => c.estado === 'borrador') ?? null
}

export interface PasoFormulario {
  nombre: string
  campos: Campo[]
}

/**
 * Un paso por bloque (`paso` de cada campo), en el orden en que aparecen. Solo campos visibles
 * (`visibleSi`) y que no fijan la tarea ni la app; los pasos que se quedan sin campos no se muestran.
 */
export function calcularPasos(plantilla: Plantilla, valores: ValoresCaptura, fijos: ReadonlySet<string>): PasoFormulario[] {
  const todos = { ...valores, ...calcularCampos(plantilla, valores) }
  const pasos = new Map<string, Campo[]>()
  for (const campo of plantilla.campos) {
    const nombre = campo.paso?.trim() || PASO_SIN_NOMBRE
    if (!pasos.has(nombre)) pasos.set(nombre, [])
    if (fijos.has(campo.id) || !campoVisible(plantilla, campo, todos)) continue
    pasos.get(nombre)?.push(campo)
  }
  // La firma va primero: debajo de los comentarios quedaba tapada por «Siguiente» en un celular chico.
  const firmaPrimero = (campos: Campo[]) => [...campos.filter((c) => c.debeSerSi), ...campos.filter((c) => !c.debeSerSi)]
  return [...pasos.entries()].filter(([, campos]) => campos.length > 0).map(([nombre, campos]) => ({ nombre, campos: firmaPrimero(campos) }))
}

/**
 * El bloque como pregunta, igual que se la harían a la persona. La clave es el `paso` de la plantilla.
 * SUPUESTO: un paso que no está aquí (o que alguien agregue en la base) se muestra con su nombre.
 */
const PREGUNTA_PASO: Record<string, string> = {
  Lugar: '¿Dónde fue?',
  Aves: '¿Cuántas aves hay?',
  Mortalidad: '¿Cuántas aves murieron?',
  Alimento: '¿Cuánto alimento serviste?',
  Agua: '¿Cuánta agua usaste?',
  Huevo: '¿Cuánto huevo hubo?',
  Ambiente: '¿Cómo está el ambiente?',
  Observaciones: '¿Algo que anotar?',
  Vacuna: '¿Qué vacuna pusiste?',
  Dosis: '¿Qué vacuna es?',
  Decisión: '¿Se aplaza o ya se aplicó?',
  Biológico: '¿Qué frasco usaste?',
  Limpieza: '¿Qué limpiaste?',
  Revisión: '¿Qué revisaste?',
  Carga: '¿Qué entró a la incubadora?',
  Nacedora: '¿Cuándo pasó a la nacedora?',
  Eclosión: '¿Cuántas aves nacieron?',
  Entrega: '¿Qué entregaste?',
  Recepción: '¿De quién recibiste?',
  Piezas: '¿Cuántas piezas llegaron?',
  Merma: '¿Cuánta merma hubo?',
  Movimiento: '¿Qué movimiento fue?',
  'Número de aves': '¿Cuántas aves son?',
  'Salida de aves': '¿A dónde van?',
  Motivo: '¿Por qué?',
  Cantidad: '¿Cuánto fue?',
  Destino: '¿A dónde va?',
  Pedido: '¿Qué hace falta?',
}

export function preguntaPaso(nombre: string, codigo?: string, valores: ValoresCaptura = {}): string {
  // En un conteo el motivo es opcional y todavía no se sabe si hubo diferencia: «¿Por qué?» no se entiende.
  if (codigo === 'R-07' && nombre === 'Motivo' && valores.tipo === 'conteo') return '¿Algo que anotar?'
  return PREGUNTA_PASO[nombre] ?? nombre
}

/**
 * Cantidades que casi no cambian de un día a otro: solo en ellas se ofrece «Usar 388, como ayer».
 * Nunca en mortalidad, huevo ni alimento, donde repetir sin contar escondería un problema.
 */
export function ofreceIgualQueAyer(campoId: string): boolean {
  return campoId === 'hembras_presentes' || campoId === 'machos_presentes'
}

/** Con qué arranca una captura nueva: las opciones que la rutina recuerda, como se eligieron la vez anterior. */
export function opcionesRecordadas(plantilla: Pick<Plantilla, 'campos'>, anterior: ValoresCaptura | null): ValoresCaptura {
  const recordadas = plantilla.campos.filter((c) => c.recordar && c.opciones?.some((o) => o.valor === anterior?.[c.id]))
  return Object.fromEntries(recordadas.map((c) => [c.id, anterior?.[c.id]]))
}

/** El agua opcional que se dejó vacía: el resumen dice «sin medir», para que no parezca un cero. */
export function sinMedir(plantilla: Pick<Plantilla, 'campos'>, valores: ValoresCaptura): Campo[] {
  return plantilla.campos.filter((c) => c.id === 'agua_litros' && !c.obligatorio && vacio(valores[c.id]))
}

/** Movimientos en los que muchas veces se va la parvada completa. */
const SE_PUEDEN_IR_TODAS: readonly unknown[] = ['separar', 'juntar', 'salida_cliente', 'salida_centro']

/** «Todas: 498», con las aves de hoy, en un movimiento de parvada. Solo se ofrece: la persona decide. */
export function atajoTodas(codigo: string, campoId: string, valores: ValoresCaptura, referencias: Record<string, number>): { texto: string; valor: number } | null {
  if (codigo !== 'R-07' || !SE_PUEDEN_IR_TODAS.includes(valores.tipo)) return null
  if (campoId !== 'hembras' && campoId !== 'machos') return null
  const valor = referencias[`${campoId}_actuales`]
  return valor ? { texto: `${campoId === 'hembras' ? 'Todas' : 'Todos'}: ${textoNumero(valor)}`, valor } : null
}

/** «La app calcula menos aves» dice cuántas y de cuáles: hembras y machos avisan por separado. */
export function conAvesCalculadas(codigo: string, avisos: Problema[], referencias: Record<string, number>): Problema[] {
  if (codigo !== 'R-07') return avisos
  return avisos.map((a) => {
    const n = referencias[`${a.campo}_actuales`]
    if ((a.campo !== 'hembras' && a.campo !== 'machos') || n === undefined) return a
    const cuantas = n === 1 ? (a.campo === 'hembras' ? '1 hembra' : '1 macho') : `${textoNumero(n)} ${a.campo}`
    return { ...a, mensaje: a.mensaje.replace('La app calcula menos aves.', `La app calcula ${cuantas}.`) }
  })
}

/** Lo que identifica un registro antes de enviarlo: de quién es, cuál es y a dónde va. */
const IDENTIFICAN: Record<string, readonly string[]> = {
  'R-05': ['parvada', 'vacuna'],
  'R-07': ['parvada', 'tipo', 'parvada_destino', 'a_corral', 'codigo_nuevo', 'cliente_granja', 'centro_destino'],
  'R-08': ['producto', 'tipo_movimiento', 'origen_destino'],
  'R-15': ['destino_tipo', 'destino'],
  'R-27': ['parvada', 'vacuna', 'decision', 'nueva_fecha', 'fecha_aplicacion'],
}

/** Los campos de «Revisa y envía» que dicen qué se manda; solo los que se ven y tienen valor. */
export function camposQueIdentifican(plantilla: Pick<Plantilla, 'codigo' | 'campos'>, valores: ValoresCaptura): Campo[] {
  const ids = IDENTIFICAN[plantilla.codigo] ?? []
  return plantilla.campos.filter((c) => ids.includes(c.id) && !vacio(valores[c.id]) && campoVisible(plantilla, c, valores))
}

/** Lo que hay que saber antes de escribir los números de un paso. */
export function indicacionPaso(codigo: string, paso: PasoFormulario, valores: ValoresCaptura): string | null {
  if (codigo !== 'R-07' || valores.tipo !== 'conteo' || !paso.campos.some((c) => c.id === 'hembras')) return null
  return 'Primero saca las muertas del día. Luego cuenta solo las vivas.'
}

/** Al cerrar una parvada en la que la app todavía calcula aves. Solo avisa: se puede seguir. */
export function avisoAlCerrar(codigo: string, valores: ValoresCaptura, referencias: Record<string, number>): string | null {
  const aves = referencias.aves_presentes ?? 0
  if (codigo !== 'R-07' || valores.tipo !== 'cierre' || aves <= 0) return null
  return aves === 1 ? 'La app calcula 1 ave. Al cerrar queda en 0.' : `La app calcula ${textoNumero(aves)} aves. Al cerrar quedan en 0.`
}

/** Lo que el celular sabe de los productos de la bodega. */
export interface ProductosBodega {
  insumos: readonly Insumo[]
  nombres: readonly InsumoNombre[]
  /** Ids de los que ya se han movido en el centro. */
  recientes: readonly string[]
}

/** La unidad en que se captura un producto de catálogo. */
const CAMPO_UNIDAD = 'unidad'

/** El campo `unidad` con solo las unidades del producto elegido (y la que ya estaba, para que siempre se vea). */
export function conUnidadesDelProducto(plantilla: Pick<Plantilla, 'campos'>, campo: Campo, valores: ValoresCaptura, productos: ProductosBodega): Campo {
  const delCatalogo = plantilla.campos.find((c) => c.catalogo)
  if (campo.id !== CAMPO_UNIDAD || !campo.opciones || !delCatalogo) return campo
  const insumo = buscarInsumo(String(valores[delCatalogo.id] ?? ''), productos.insumos, productos.nombres)
  const suyas = unidadesDe(insumo, campo.opciones.map((o) => o.valor))
  return { ...campo, opciones: campo.opciones.filter((o) => suyas.includes(o.valor) || o.valor === valores[CAMPO_UNIDAD]) }
}

/**
 * Lo que cambia al poner un producto: su nombre y, si hace falta, la unidad. La unidad habitual solo se propone si la
 * persona no eligió otra (la que había puesto el producto anterior no cuenta); una que no va con el producto se quita.
 */
export function cambiosDeProducto(plantilla: Pick<Plantilla, 'campos'>, campoId: string, nombre: string, valores: ValoresCaptura, productos: ProductosBodega): Record<string, ValorCampo> {
  const cambios: Record<string, ValorCampo> = { [campoId]: nombre }
  const opciones = plantilla.campos.find((c) => c.id === CAMPO_UNIDAD)?.opciones
  if (!opciones) return cambios
  const buscar = (texto: ValorCampo) => buscarInsumo(String(texto ?? ''), productos.insumos, productos.nombres)
  const [antes, ahora] = [buscar(valores[campoId]), buscar(nombre)]
  if (antes?.id === ahora?.id) return cambios
  const actual = valores[CAMPO_UNIDAD] || null
  const suyas = unidadesDe(ahora, opciones.map((o) => o.valor))
  const laEligio = actual !== null && actual !== antes?.unidad_habitual
  const habitual = ahora?.unidad_habitual
  const unidad = laEligio && suyas.includes(String(actual)) ? actual : habitual && suyas.includes(habitual) ? habitual : null
  if (unidad !== actual) cambios[CAMPO_UNIDAD] = unidad
  return cambios
}

/** El campo que dice de qué parvada es la captura: el primero de ese tipo. Los demás son destinos. */
export function campoParvada(plantilla: Pick<Plantilla, 'campos'>): Campo | undefined {
  return plantilla.campos.find((c) => c.tipo === 'parvada')
}

interface Sustantivo {
  palabra: string
  femenino: boolean
}

/** Qué se envía, según el nombre de la rutina. */
function sustantivo(nombre: string): Sustantivo {
  const n = nombre.toLowerCase()
  if (n.includes('bitácora')) return { palabra: 'bitácora', femenino: true }
  // «Reporte semanal del centro» es como se llamaba en la versión 1.
  if (n.includes('informe') || n.includes('reporte')) return { palabra: 'informe', femenino: false }
  if (n.includes('inventario') || n.includes('conteo')) return { palabra: 'inventario', femenino: false }
  if (n.includes('pedido')) return { palabra: 'pedido', femenino: false }
  // «Aplazar o aclarar una vacuna» no registra una vacunación: decir que se envió una confundiría.
  if (n.includes('vacunación')) return { palabra: 'vacunación', femenino: true }
  if (n.includes('plan')) return { palabra: 'plan', femenino: false }
  if (n.includes('limpieza')) return { palabra: 'limpieza', femenino: true }
  if (n.includes('entrega')) return { palabra: 'entrega', femenino: true }
  if (n.includes('salida')) return { palabra: 'salida', femenino: true }
  return { palabra: 'registro', femenino: false }
}

/** Botón con verbo según la rutina («Enviar bitácora»). */
export function verboEnviar(nombre: string): string {
  return `Enviar ${sustantivo(nombre).palabra}`
}

/** «Tu bitácora quedó guardada y se enviará sola.» / «Tu registro quedó guardado y se enviará solo.» */
export function fraseGuardadaSinSenal(nombre: string): string {
  const s = sustantivo(nombre)
  return s.femenino
    ? `Tu ${s.palabra} quedó guardada y se enviará sola.`
    : `Tu ${s.palabra} quedó guardado y se enviará solo.`
}

/** «Tu bitácora ya llegó.» */
export function fraseEnviada(nombre: string): string {
  const s = sustantivo(nombre)
  return `Tu ${s.palabra} ya ${s.femenino ? 'quedó enviada' : 'quedó enviado'}.`
}

/** Guía de encuadre en palabras, según el campo de foto. */
export function guiaFoto(campo: Pick<Campo, 'id' | 'etiqueta'>): string {
  const t = `${campo.id} ${campo.etiqueta}`.toLowerCase()
  if (t.includes('frasco')) return 'Que se vea el frasco con su lote.'
  if (t.includes('odómetro') || t.includes('odometro')) return 'Que se lean bien los números del odómetro.'
  if (t.includes('firma')) return 'Que se vea la firma completa de quien recibió.'
  if (t.includes('comprobante')) return 'Que se lea completo el comprobante, sin sombras.'
  if (t.includes('antes')) return 'Toma el área completa antes de limpiar. Después toma la otra desde el mismo lugar.'
  if (t.includes('después') || t.includes('despues')) return 'Toma el área completa desde el mismo lugar que la foto de antes.'
  if (t.includes('entrega') || t.includes('salida')) return 'Que se vea lo que sale y el vehículo.'
  return 'Que se vea claro lo que estás registrando, con buena luz.'
}

/** «Falta la foto del frasco con el lote». */
export function mensajeFaltaFoto(campo: Pick<Campo, 'etiqueta'>): string {
  const e = campo.etiqueta.trim()
  if (/^foto\b/i.test(e)) return `Falta la ${e.charAt(0).toLowerCase()}${e.slice(1)}.`
  return `Falta la foto: ${e}.`
}

/** Texto de un valor para mostrarlo en la pantalla. */
export function textoNumero(n: number | null | undefined, unidad?: string): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  const t = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(n)
  return unidad ? `${t} ${unidad}` : t
}

/** Unidad visible de un campo; si no trae, la de su campo hermano `*_unidad` (costales, kilos). */
export function unidadVisible(plantilla: Plantilla, campo: Campo, valores: ValoresCaptura): string | undefined {
  if (campo.unidad) return campo.unidad
  if (!campo.id.endsWith('_cantidad')) return undefined
  const hermano = plantilla.campos.find((c) => c.id === `${campo.id.slice(0, -'_cantidad'.length)}_unidad`)
  const elegida = hermano?.opciones?.find((o) => o.valor === valores[hermano.id])
  return elegida ? elegida.etiqueta.toLowerCase() : undefined
}

function vacio(v: ValorCampo): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)
}

/** Campos que la persona cambió y el servidor no tiene. Un lote recién abierto para completarlo no trae ninguno. */
export function cambiosSinEnviar(captura: Pick<CapturaLocal, 'camposActualizadosEn' | 'enviadaEn'>): string[] {
  const enviadaEn = captura.enviadaEn ?? ''
  return Object.entries(captura.camposActualizadosEn).flatMap(([campo, hora]) => (hora > enviadaEn ? [campo] : []))
}

/** El primer paso donde falta algo de lo pedido; -1 si ya está todo o si la versión de la rutina no lo tiene. */
export function pasoPorTerminar(pasos: readonly PasoFormulario[], pedido: PasoPedido | null, valores: ValoresCaptura): number {
  return pasos.findIndex((p) => p.campos.some((c) => pedido?.campos.includes(c.id) && vacio(valores[c.id])))
}

/** Lo opcional que se llena en otro momento del mismo registro: el vehículo que ya salió y falta que regrese. */
const SE_LLENA_DESPUES: Record<string, string> = { 'R-14': 'km_final' }

/** El paso que quedó esperando en un borrador («Regreso» del vehículo); -1 si no hay o ya se llenó. */
export function pasoEnEspera(codigo: string, pasos: readonly PasoFormulario[], valores: ValoresCaptura): number {
  const campo = SE_LLENA_DESPUES[codigo]
  return vacio(valores[campo]) ? pasos.findIndex((p) => p.campos.some((c) => c.id === campo)) : -1
}

/**
 * La rutina con los campos del paso pedido como obligatorios. Solo para la pantalla: la plantilla guardada no cambia.
 * Si en la misma visita se empezó el paso que va después, también se pide lo principal de ese.
 *
 * SUPUESTO: si todavía no es el día y la persona corrigió un paso anterior (por ejemplo, los huevos de la carga),
 * puede enviar solo eso. Si ya es el día, o si empezó el paso pedido o el de después, hay que terminarlo.
 */
export function conPasoPedido(plantilla: Plantilla, pedido: PasoPedido | null, valores: ValoresCaptura, cambios: readonly string[]): Plantilla {
  if (!pedido) return plantilla
  const paso = (principales: readonly string[]) => {
    const suyos = plantilla.campos.filter((c) => principales.includes(c.id))
    const nombres = new Set(suyos.map((c) => c.paso))
    // Los calculados no cuentan: al borrar un número queda guardado el último resultado. Las fotos tampoco: se
    // pueden tomar desde la carga y no dicen que el paso ya pasó.
    const empezado = plantilla.campos.some((c) => nombres.has(c.paso) && c.tipo !== 'calculado' && c.tipo !== 'foto' && !vacio(valores[c.id]))
    return { principales: suyos, nombres, empezado }
  }
  const actual = paso(pedido.campos)
  const despues = paso(pedido.despues)
  const corrigioAnterior = plantilla.campos.some((c) => cambios.includes(c.id) && !actual.nombres.has(c.paso) && !despues.nombres.has(c.paso))
  const soloCorreccion = !pedido.toca && corrigioAnterior && !actual.empezado && !despues.empezado
  const obligatorios = new Set([...(soloCorreccion ? [] : actual.principales), ...(despues.empezado ? despues.principales : [])])
  if (obligatorios.size === 0) return plantilla
  return { ...plantilla, campos: plantilla.campos.map((c) => (obligatorios.has(c) ? { ...c, obligatorio: true } : c)) }
}

/**
 * Datos listos para guardar o enviar: números como número, sin los campos ocultos ni vacíos, con los
 * calculados al día y sin los campos sintéticos del lugar.
 */
export function datosParaGuardar(plantilla: Plantilla, valores: ValoresCaptura): Record<string, unknown> {
  const calculados = calcularCampos(plantilla, valores)
  const todos: ValoresCaptura = { ...valores, ...calculados }
  const datos: Record<string, unknown> = {}
  for (const campo of plantilla.campos) {
    if (campo.id === CAMPO_LUGAR_AREA || campo.id === CAMPO_LUGAR_PARVADA) continue
    if (!campoVisible(plantilla, campo, todos)) continue
    const v = todos[campo.id]
    if (vacio(v)) continue
    if (campo.tipo === 'entero' || campo.tipo === 'decimal') {
      const n = aNumero(v)
      datos[campo.id] = n ?? v
    } else {
      datos[campo.id] = v
    }
  }
  return datos
}

/** Ids de todas las fotos de la captura (en el orden de los campos). */
export function fotosDe(plantilla: Plantilla, valores: ValoresCaptura): string[] {
  const ids: string[] = []
  for (const campo of plantilla.campos) {
    if (campo.tipo !== 'foto') continue
    const v = valores[campo.id]
    if (typeof v === 'string' && v) ids.push(v)
    else if (Array.isArray(v)) ids.push(...v.filter((x): x is string => typeof x === 'string' && x !== ''))
  }
  return ids
}

/** Valores numéricos de ayer para sugerir (solo números). */
export function sugerenciaDe(ayer: ValoresCaptura | null | undefined, campoId: string): number | null {
  if (!ayer) return null
  return aNumero(ayer[campoId])
}

/** Lo guardado (datos de un borrador) a los valores del formulario (números como texto). */
export function valoresDesdeDatos(datos: Record<string, unknown> | null | undefined): ValoresCaptura {
  const valores: ValoresCaptura = {}
  if (!datos) return valores
  for (const [k, v] of Object.entries(datos)) {
    if (typeof v === 'number') valores[k] = String(v)
    else if (typeof v === 'string' || typeof v === 'boolean' || v === null) valores[k] = v
    else if (Array.isArray(v)) valores[k] = v.filter((x): x is string => typeof x === 'string')
  }
  return valores
}

/** UUID v4 creado en el celular (identificador de la captura, el servidor es idempotente). */
export function nuevoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** id del control de un campo (el foco va ahí cuando tiene un error). */
export function idControl(campoId: string): string {
  return `campo-${campoId}`
}

/**
 * Valores con los que arranca una captura por evento, desde la dirección: `?v.parvada=…&v.vacuna=…`
 * (los pone el calendario de vacunas, el detalle de parvada, inventario o vehículos).
 */
export function valoresDeBusqueda(busqueda: URLSearchParams): Record<string, string> {
  const valores: Record<string, string> = {}
  for (const [clave, valor] of busqueda.entries()) {
    if (clave.startsWith('v.') && clave.length > 2 && valor !== '') valores[clave.slice(2)] = valor
  }
  return valores
}

/** Dirección para capturar una rutina por evento con valores preseleccionados. */
export function urlCaptura(codigo: string, valores: Record<string, string | null | undefined> = {}): string {
  const busqueda = new URLSearchParams()
  for (const [clave, valor] of Object.entries(valores)) {
    if (valor) busqueda.set(`v.${clave}`, valor)
  }
  const texto = busqueda.toString()
  return `/centros/capturar/nueva/${codigo}${texto ? `?${texto}` : ''}`
}
