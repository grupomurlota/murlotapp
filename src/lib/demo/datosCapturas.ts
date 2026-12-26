/**
 * Bloque 2 · Capturas INVENTADAS del modo demostración (docs/TECNICO-PILOTO.md §10).
 *
 * Para cada tarea enviada o revisada del historial (las que genera `datos.ts`) crea su captura en
 * `public.capturas` con valores verosímiles según los campos de su plantilla:
 *
 * - R-01 reproductoras: hembras ~300-560 según la parvada, mortalidad 0-1, huevo por clase con
 *   ~70-85 % de postura; en Veracruz baja poco a poco.
 * - R-02 crecimiento: mortalidad 0-1, alimento por etapa (iniciador, crecimiento, desarrollo).
 * - R-03 recolección: huevo por clase según las gallinas del área.
 * - R-10, R-19, R-21, R-26 y cualquier otra: valores genéricos dentro de los rangos de la plantilla.
 *
 * Algunos días traen mortalidad alta o postura baja (para que el Mando tenga alertas que mostrar)
 * y quedan un par de conflictos de sincronización de ejemplo (RF-CEN-05).
 *
 * Reglas (las de `datos.ts`): todo inventado, sin montos; determinista (cada captura usa su propia
 * semilla, derivada del id de su tarea, así que agregar días no cambia las anteriores); respeta
 * `ctx.desde`; corre como superusuario con los disparadores apagados y con `on conflict do nothing`.
 * Una tarea que ya tiene captura (por ejemplo, la que hizo quien prueba la demostración) no recibe
 * otra.
 */
import { conCalculados } from '../routines/calcular'
import type { Campo, ValoresCaptura } from '../routines/tipos'
import { uuidV5 } from '../routines/tareas'
import { crearAzar, semillaDeTexto, type Azar } from './azar'
import { insertarFilas } from './datosInsertar'
// Solo tipos: datos.ts importa este archivo (no hay ciclo en tiempo de ejecución).
import type { ContextoDemo } from './datos'

/** Espacio de nombres (UUID v5) de los ids de capturas, conflictos y fotos de demostración. No cambia. */
const NAMESPACE_CAPTURAS_DEMO = '6f3b0c1e-2a54-4d7e-9b8a-3c1d5e7f9a20'

/** Bucket privado de evidencias (migración 0006). */
const BUCKET_EVIDENCIAS = 'evidencias'

/**
 * Foto de demostración: JPEG de 64 × 48 (552 bytes) color pulpa con un huevo. Inventada, generada
 * con una línea de código; ninguna foto real de un centro.
 */
const FOTO_DEMO_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAwAEADASIAAhEBAxEB/8QAGQABAQADAQAAAAAAAAAAAAAAAAEDBAUG/8QAJRAAAQQBAwMFAQAAAAAAAAAAAQACAxEEEiExBRMUIkFRYYEz/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAEC/8QAFREBAQAAAAAAAAAAAAAAAAAAAAH/2gAMAwEAAhEDEQA/APZoiLDQiKQxSZsskcUjoo4jUkjQC7VQIa0EEcEEkj3ob2QRUUyMeTADXvmfPA5waXPDQ5jiaHAAIJIHFg/IO1QEREUREQFtdEbXSMd9/wBgZq+NZL6/NVfi1Vt9EcD0fFZ7xM7LvtzPQa+raVYlZ83H8vByMbVo70bo9VXVirpcjFm8jFhn06e6xr6u6sWuzlTtxcWbIkDiyFjnuDeSAL2XFw4nQYUELyC6ONrCRxYFJSMyIiiiIiAmNkeA+TW17saR2o6GlxjceaaOQedhYJJ3s0REXLy29Qj7EDZGwEjuuexzC7e9ABANH3J2o1vZqIiWgiIiv//Z'

/** Id de la captura de demostración de una tarea (determinista). */
export function idCapturaDemo(tareaId: string): string {
  return uuidV5(`captura|${tareaId}`, NAMESPACE_CAPTURAS_DEMO)
}

/* ------------------------------------------------------------------------------------------
 * Lo que se lee de la base
 * ---------------------------------------------------------------------------------------- */

interface PlantillaConCampos {
  id: string
  codigo: string
  version: number
  campos: Campo[]
}

interface ParvadaDemo {
  id: string
  centro_id: string
  area_id: string | null
  hembras_iniciales: number
  machos_iniciales: number
  nacimiento: string
  alta: string | null
  etapa: string
  activa: boolean
  origen: string | null
}

interface AreaDemo {
  id: string
  centro_id: string
  tipo_area: string
}

interface TareaParaCaptura {
  id: string
  codigo: string
  centro_id: string
  centro: string
  plantilla_id: string
  plantilla_version: number
  fecha: string
  area_id: string | null
  parvada_id: string | null
  estado: string
  creado_ms: number
  creado_por: string | null
}

async function filas<T>(ctx: ContextoDemo, sql: string, params?: unknown[]): Promise<T[]> {
  return (await ctx.db.query(sql, params)).rows as T[]
}

/* ------------------------------------------------------------------------------------------
 * Fechas
 * ---------------------------------------------------------------------------------------- */

function msDeFecha(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number)
  return Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)
}

/** Días completos entre dos fechas `AAAA-MM-DD` (b − a). */
function diasEntre(a: string, b: string): number {
  return Math.round((msDeFecha(b) - msDeFecha(a)) / 86_400_000)
}

function diaDeLaSemana(fecha: string): number {
  return new Date(msDeFecha(fecha)).getUTCDay()
}

/** `HH:MM` en la hora de la Ciudad de México (UTC−6, sin horario de verano) de una marca en ms. */
function horaMexico(ms: number): string {
  return new Date(ms - 6 * 3_600_000).toISOString().slice(11, 16)
}

/* ------------------------------------------------------------------------------------------
 * Días con alerta (para el bloque 4)
 * ---------------------------------------------------------------------------------------- */

type Alerta = 'mortalidad_alta' | 'postura_baja' | null

/**
 * ¿Ese lugar (parvada o área) tuvo un mal día? Unos pocos al azar (por lugar y fecha) y algunos fijos
 * en la última semana para que siempre haya alertas recientes que mostrar.
 * SUPUESTO: ~1 % de días con mortalidad alta y ~2 % con postura baja; los umbrales reales los define
 * el MVZ (P-035).
 */
function alertaDelDia(lugar: string, fecha: string, fijas: ReadonlyMap<string, Alerta>): Alerta {
  const fija = fijas.get(`${lugar}|${fecha}`)
  if (fija !== undefined) return fija
  const x = crearAzar(semillaDeTexto(`demo:capturas:alerta:${lugar}:${fecha}`)).siguiente()
  if (x < 0.012) return 'mortalidad_alta'
  if (x < 0.032) return 'postura_baja'
  return null
}

/**
 * Tareas que se capturaron a la mañana siguiente, después de las 6: una por centro cada tercer día del calendario, así
 * en cualquier semana hay dos o tres y no cambian al ponerse al día. Las de hoy todavía no pueden ser tardías.
 */
function tareasTardias(tareas: readonly TareaParaCaptura[], hoy: string): ReadonlySet<string> {
  const primeras = new Map<string, string>()
  for (const t of tareas) {
    const lugar = `${t.centro_id}|${t.fecha}`
    if (t.codigo === 'R-21') continue
    if (t.fecha < hoy && (msDeFecha(t.fecha) / 86_400_000) % 3 === 0 && !primeras.has(lugar)) primeras.set(lugar, t.id)
  }
  return new Set(primeras.values())
}

/* ------------------------------------------------------------------------------------------
 * Valores por plantilla
 * ---------------------------------------------------------------------------------------- */

interface Entorno {
  tarea: TareaParaCaptura
  plantilla: PlantillaConCampos
  parvada: ParvadaDemo | undefined
  /** Gallinas del área (para R-03): la suma de las parvadas activas que están ahí. */
  hembrasDelArea: number
  areasDelCentro: AreaDemo[]
  alerta: Alerta
  /** Cuánto de la postura normal pone ese día (1 = toda). */
  tendenciaPostura: number
  /** Rutinas de la semana que nadie hizo (solo para el informe semanal). */
  faltaron: number
  capturadoMs: number
  /** Ruta para una foto de un campo (la agrega a las fotos de la captura). */
  foto: (campo: string) => string
}

const OBSERVACIONES = [
  'Todo normal.',
  'Se cambió una lámpara de la caseta.',
  'Bebederos lavados en la mañana.',
  'Las aves comieron bien.',
  'Se revisaron los nidos.',
  'Llovió en la tarde; se cerraron cortinas.',
] as const

const OBSERVACIONES_ALERTA = [
  'Aves decaídas en la mañana; se avisó al MVZ.',
  'Mucho calor: se encontraron aves muertas cerca de los bebederos.',
  'Se notó menos huevo; se revisa alimento y agua.',
] as const

const PRODUCTOS_LIMPIEZA = ['Cloro al 5 %', 'Cal hidratada', 'Agua y jabón', 'Desinfectante de amonio cuaternario'] as const

const REVISION_DEL_CENTRO = ['agua', 'luz', 'calentadores', 'puertas'] as const

const COMENTARIOS_SEMANA = [
  'Semana sin novedades.',
  'Se completaron las bitácoras de la semana.',
  'Faltó gas un día; ya se resurtió.',
  'Se hizo la limpieza profunda de la bodega.',
] as const

const MOTIVOS_FALTANTES = [
  'No hubo señal un día y nadie lo anotó después.',
  'Faltó una persona a media semana.',
  'Se nos pasó anotar unas limpiezas.',
] as const

/** Reparte `total` en partes enteras con esas proporciones; lo que sobra va a la primera. */
function repartir(azar: Azar, total: number, proporciones: readonly number[]): number[] {
  const partes = proporciones.map((p) => Math.max(0, Math.floor(total * p * (0.85 + azar.siguiente() * 0.3))))
  const resto = total - partes.reduce((s, x) => s + x, 0)
  partes[0] = Math.max(0, (partes[0] ?? 0) + resto)
  return partes
}

function redondear(valor: number, decimales = 1): number {
  const f = 10 ** decimales
  return Math.round(valor * f) / f
}

/** Edad en días de la parvada en esa fecha. */
function edadDias(parvada: ParvadaDemo | undefined, fecha: string): number {
  return parvada ? Math.max(0, diasEntre(parvada.nacimiento, fecha)) : 0
}

/** Hembras presentes verosímiles: bajan poco a poco con la edad. */
function hembrasPresentes(azar: Azar, parvada: ParvadaDemo | undefined, fecha: string): number {
  // Una separada empezó con esas aves hace poco, aunque hayan nacido hace meses.
  if (parvada?.origen) return parvada.hembras_iniciales
  const iniciales = parvada?.hembras_iniciales || 400
  // Las que ya estaban crecidas cuando su centro empezó a usar la app entraron con las aves de ese día.
  if (parvada?.alta && parvada.alta > parvada.nacimiento) return Math.max(1, iniciales - Math.round(diasEntre(parvada.alta, fecha) * 0.15))
  const edad = edadDias(parvada, fecha)
  const factor = parvada?.etapa === 'reproductora' || parvada?.etapa === 'postura' ? 0.04 : 0.02
  return Math.max(1, Math.round(iniciales * 0.97 - edad * factor - azar.entero(0, 2)))
}

/**
 * El alimento, a veces pesado y a veces calculado, y el agua sin medir una de cada cinco veces. Va al final de cada
 * bitácora para no cambiar los demás números inventados.
 */
function comoSeMidio(azar: Azar, enCostales: boolean): ValoresCaptura {
  return {
    alimento_como: enCostales || azar.probabilidad(0.5) ? 'pesado' : 'calculado',
    ...(azar.probabilidad(0.2) ? { agua_litros: undefined } : {}),
  }
}

function valoresR01(azar: Azar, e: Entorno): ValoresCaptura {
  const hembras = hembrasPresentes(azar, e.parvada, e.tarea.fecha)
  const machosIniciales = e.parvada?.machos_iniciales || Math.round(hembras / 10)
  const machos = Math.max(0, Math.round(machosIniciales * 0.95 - edadDias(e.parvada, e.tarea.fecha) * 0.004))
  const mortalidadHembras = e.alerta === 'mortalidad_alta' ? azar.entero(8, 14) : azar.probabilidad(0.12) ? 1 : 0
  const postura = e.alerta === 'postura_baja' ? 0.48 + azar.siguiente() * 0.1 : (0.74 + azar.siguiente() * 0.09) * e.tendenciaPostura
  const total = Math.round(hembras * postura)
  const [incubable, noIncubable, jumbo, canica, fragil, deforme, roto, picado] = repartir(
    azar,
    total,
    [0.76, 0.08, 0.035, 0.03, 0.02, 0.015, 0.015, 0.01],
  )
  const kg = hembras * 0.115 + machos * 0.13
  const enCostales = azar.probabilidad(0.3)
  return {
    parvada: e.tarea.parvada_id ?? undefined,
    hembras_presentes: hembras,
    machos_presentes: machos,
    mortalidad_hembras: mortalidadHembras,
    mortalidad_machos: azar.probabilidad(0.02) ? 1 : 0,
    alimento_tipo: 'reproductora',
    alimento_cantidad: enCostales ? Math.round((kg / 25) * 2) / 2 : redondear(kg),
    alimento_unidad: enCostales ? 'costal_25' : 'kg',
    agua_litros: redondear((hembras + machos) * (0.22 + azar.siguiente() * 0.05)),
    huevo_primera_incubable: incubable,
    huevo_primera_no_incubable: noIncubable,
    huevo_jumbo: jumbo,
    huevo_canica: canica,
    huevo_fragil: fragil,
    huevo_deforme: deforme,
    huevo_roto: roto,
    huevo_picado: picado,
    ...(e.alerta ? { observaciones: azar.elegir(OBSERVACIONES_ALERTA) } : azar.probabilidad(0.2) ? { observaciones: azar.elegir(OBSERVACIONES) } : {}),
    ...(azar.probabilidad(0.1) ? { foto: e.foto('foto') } : {}),
    ...comoSeMidio(azar, enCostales),
  }
}

function valoresR02(azar: Azar, e: Entorno): ValoresCaptura {
  const hembras = hembrasPresentes(azar, e.parvada, e.tarea.fecha)
  const edad = edadDias(e.parvada, e.tarea.fecha)
  // SUPUESTO: etapa de alimento por semanas de edad (iniciador < 6, crecimiento < 12, desarrollo después).
  const etapa = edad < 42 ? 'iniciador' : edad < 84 ? 'crecimiento' : 'desarrollo'
  const kgPorAve = etapa === 'iniciador' ? 0.03 : etapa === 'crecimiento' ? 0.055 : 0.075
  const kg = hembras * kgPorAve * (0.92 + azar.siguiente() * 0.16)
  const enCostales = azar.probabilidad(0.4)
  return {
    parvada: e.tarea.parvada_id ?? undefined,
    hembras_presentes: hembras,
    // Una separada tiene pocas aves: una sola muerta al día ya daría una alerta.
    mortalidad: e.parvada?.origen ? 0 : e.alerta === 'mortalidad_alta' ? azar.entero(9, 15) : azar.probabilidad(0.25) ? 1 : 0,
    alimento_etapa: etapa,
    alimento_cantidad: enCostales ? Math.max(0.5, Math.round((kg / 25) * 2) / 2) : redondear(kg),
    alimento_unidad: enCostales ? 'costal_25' : 'kg',
    agua_litros: redondear(kg * (1.9 + azar.siguiente() * 0.4)),
    ...(edad < 35 ? { temperatura_criadora: redondear(32 - edad / 7 + azar.siguiente() * 1.5) } : {}),
    comportamiento: e.alerta === 'mortalidad_alta' ? 'decaido' : azar.probabilidad(0.04) ? 'picaje' : 'normal',
    ...(azar.probabilidad(0.1) ? { foto: e.foto('foto') } : {}),
    ...comoSeMidio(azar, enCostales),
  }
}

function valoresR03(azar: Azar, e: Entorno): ValoresCaptura {
  const gallinas = e.hembrasDelArea || 800
  const postura = e.alerta === 'postura_baja' ? 0.52 + azar.siguiente() * 0.1 : 0.76 + azar.siguiente() * 0.12
  const total = Math.round(gallinas * postura)
  const [primera, jumbo, segunda, fragil, deforme, roto, picado] = repartir(azar, total, [0.74, 0.06, 0.09, 0.03, 0.02, 0.03, 0.02])
  return {
    area: e.tarea.area_id ?? undefined,
    huevo_primera: primera,
    huevo_jumbo: jumbo,
    huevo_segunda: segunda,
    huevo_fragil: fragil,
    huevo_deforme: deforme,
    huevo_roto: roto,
    huevo_picado: picado,
  }
}

function valoresR10(azar: Azar, e: Entorno): ValoresCaptura {
  const lunes = diaDeLaSemana(e.tarea.fecha) === 1
  const tipo = lunes ? azar.elegir(['equipo', 'nidos', 'paja_nidos', 'otro'] as const) : azar.elegir(['gallinaza', 'encalado', 'control_plagas'] as const)
  const areas = e.areasDelCentro.filter((a) => (!lunes ? ['caseta', 'corral'].includes(a.tipo_area) : true))
  const area = areas.length > 0 ? azar.elegir(areas).id : e.areasDelCentro[0]?.id
  return {
    area,
    tipo,
    ...(tipo === 'otro' ? { tipo_otro: 'Lavado de cortinas' } : {}),
    // El cambio de paja no lleva producto.
    ...(tipo === 'paja_nidos' ? {} : { producto: tipo === 'encalado' ? 'Cal hidratada' : azar.elegir(PRODUCTOS_LIMPIEZA) }),
    ...(azar.probabilidad(0.2) ? { observaciones: 'Se terminó antes de mediodía.' } : {}),
    foto_antes: e.foto('foto_antes'),
    foto_despues: e.foto('foto_despues'),
  }
}

/** Cierre (R-19) y apertura (R-26): la misma lista, y el cierre revisa además las bitácoras. */
function valoresRevision(azar: Azar, e: Entorno, puntos: readonly string[]): ValoresCaptura {
  const revision = puntos.filter((r) => r !== 'calentadores' || azar.probabilidad(0.85))
  return {
    hora: horaMexico(e.capturadoMs),
    revision,
    ...(azar.probabilidad(0.2) ? { observaciones: azar.elegir(OBSERVACIONES) } : {}),
  }
}

/** Los campos de la versión 2: lo que cuenta la app y, si faltaron rutinas, por qué. */
function valoresR21(azar: Azar, e: Entorno): ValoresCaptura {
  return {
    comentario: azar.elegir(COMENTARIOS_SEMANA),
    ...(e.faltaron > 0
      ? { faltaron_rutinas: 'si', rutinas_faltantes: e.faltaron, motivo_faltantes: azar.elegir(MOTIVOS_FALTANTES) }
      : { faltaron_rutinas: 'no' }),
    datos_hasta: new Date(e.capturadoMs - 10 * 60_000).toISOString(),
    firma: true,
  }
}

/** ¿El campo se muestra con estos valores? (Versión mínima de `campoVisible` de validar.ts.) */
function visible(campo: Campo, valores: ValoresCaptura): boolean {
  if (!campo.visibleSi) return true
  const actual = valores[campo.visibleSi.campo]
  const esperado = campo.visibleSi.igual
  return Array.isArray(esperado) ? esperado.some((v) => v === actual) : esperado === actual
}

/** Valores genéricos dentro de los rangos de la plantilla (para rutinas sin generador propio). */
function valoresGenericos(azar: Azar, e: Entorno): ValoresCaptura {
  const valores: ValoresCaptura = {}
  for (const campo of e.plantilla.campos) {
    if (campo.tipo === 'calculado' || !visible(campo, valores)) continue
    // Lo opcional a veces se queda vacío.
    if (!campo.obligatorio && !azar.probabilidad(campo.tipo === 'foto' ? 0.1 : 0.4)) continue
    const min = campo.min ?? 0
    const max = campo.max ?? min + 50
    switch (campo.tipo) {
      case 'entero':
        valores[campo.id] = azar.entero(Math.ceil(min), Math.min(Math.floor(max), Math.ceil(min) + 50))
        break
      case 'decimal':
        valores[campo.id] = redondear(min + azar.siguiente() * Math.min(max - min, 50))
        break
      case 'opcion':
        if (campo.opciones?.length) valores[campo.id] = azar.elegir(campo.opciones).valor
        break
      case 'opciones':
        if (campo.opciones?.length) valores[campo.id] = campo.opciones.filter(() => azar.probabilidad(0.6)).map((o) => o.valor)
        break
      case 'texto':
        valores[campo.id] = azar.elegir(OBSERVACIONES)
        break
      case 'fecha':
        valores[campo.id] = e.tarea.fecha
        break
      case 'hora':
        valores[campo.id] = horaMexico(e.capturadoMs)
        break
      case 'booleano':
        valores[campo.id] = true
        break
      case 'foto':
        valores[campo.id] = e.foto(campo.id)
        break
      case 'parvada':
        if (e.tarea.parvada_id) valores[campo.id] = e.tarea.parvada_id
        break
      case 'area':
        valores[campo.id] = e.tarea.area_id ?? (e.areasDelCentro.length > 0 ? azar.elegir(e.areasDelCentro).id : undefined)
        break
    }
  }
  return valores
}

function valoresDe(azar: Azar, e: Entorno): ValoresCaptura {
  switch (e.plantilla.codigo) {
    case 'R-01':
      return valoresR01(azar, e)
    case 'R-02':
      return valoresR02(azar, e)
    case 'R-03':
      return valoresR03(azar, e)
    case 'R-10':
      return valoresR10(azar, e)
    case 'R-19':
      return valoresRevision(azar, e, [...REVISION_DEL_CENTRO, 'bitacoras_completas'])
    case 'R-26':
      return valoresRevision(azar, e, REVISION_DEL_CENTRO)
    case 'R-21':
      return valoresR21(azar, e)
    default:
      return valoresGenericos(azar, e)
  }
}

/** Quita lo vacío (undefined) y los calculados que no se pudieron calcular (null). */
function limpiar(valores: ValoresCaptura): Record<string, unknown> {
  return Object.fromEntries(Object.entries(valores).filter(([, v]) => v !== undefined && v !== null))
}

/* ------------------------------------------------------------------------------------------
 * Inserción
 * ---------------------------------------------------------------------------------------- */

interface FilaCaptura {
  id: string
  tarea_id: string
  centro_id: string
  plantilla_id: string
  plantilla_version: number
  area_id: string | null
  parvada_id: string | null
  fecha: string
  datos: Record<string, unknown>
  campos_actualizados_en: Record<string, string>
  fotos: string[]
  capturado_en: string
  capturado_inicial_en: string
  recibido_en: string
  dispositivo: string
  creado_en: string
  creado_por: string | null
  actualizado_en: string
  actualizado_por: string | null
  /** Para elegir conflictos de ejemplo (no se inserta). */
  codigo: string
}

const COLUMNAS_CAPTURA = [
  ['id', 'uuid'],
  ['tarea_id', 'uuid'],
  ['centro_id', 'uuid'],
  ['plantilla_id', 'uuid'],
  ['plantilla_version', 'integer'],
  ['area_id', 'uuid'],
  ['parvada_id', 'uuid'],
  ['fecha', 'date'],
  ['datos', 'jsonb'],
  ['campos_actualizados_en', 'jsonb'],
  ['fotos', 'text[]'],
  ['capturado_en', 'timestamptz'],
  // Los disparadores van apagados: la primera hora se pone aquí.
  ['capturado_inicial_en', 'timestamptz'],
  ['recibido_en', 'timestamptz'],
  ['dispositivo', 'text'],
  ['creado_en', 'timestamptz'],
  ['creado_por', 'uuid'],
  ['actualizado_en', 'timestamptz'],
  ['actualizado_por', 'uuid'],
] as const

/** Filas de storage.objects (y su contenido, si la base local tiene demo_interno) para las fotos. */
export async function insertarFotos(ctx: ContextoDemo, fotos: { ruta: string; dueno: string | null; ms: number }[]): Promise<void> {
  if (fotos.length === 0) return
  const bucket = await filas<{ existe: boolean }>(ctx, `select exists (select 1 from storage.buckets where id = $1) as existe`, [
    BUCKET_EVIDENCIAS,
  ])
  if (!bucket[0]?.existe) return
  const conArchivos = await filas<{ existe: boolean }>(ctx, `select to_regclass('demo_interno.archivos') is not null as existe`)
  const bytes = Uint8Array.from(atob(FOTO_DEMO_BASE64), (c) => c.charCodeAt(0))
  const metadata = { mimetype: 'image/jpeg', size: bytes.byteLength, cacheControl: '3600' }
  const objetos = fotos.map((foto) => ({
    id: uuidV5(`objeto|${foto.ruta}`, NAMESPACE_CAPTURAS_DEMO),
    bucket_id: BUCKET_EVIDENCIAS,
    name: foto.ruta,
    owner: foto.dueno,
    metadata,
    created_at: new Date(foto.ms).toISOString(),
    updated_at: new Date(foto.ms).toISOString(),
  }))
  await insertarFilas(
    ctx.db,
    'storage.objects',
    [['id', 'uuid'], ['bucket_id', 'text'], ['name', 'text'], ['owner', 'uuid'], ['metadata', 'jsonb'], ['created_at', 'timestamptz'], ['updated_at', 'timestamptz']],
    objetos,
    'on conflict (bucket_id, name) do nothing',
  )
  if (conArchivos[0]?.existe) {
    await ctx.db.query(
      `insert into demo_interno.archivos (bucket_id, name, tipo, datos)
       select $1, n.name, 'image/jpeg', $3::bytea from jsonb_array_elements_text($2::jsonb) as n (name)
       on conflict (bucket_id, name) do nothing`,
      [BUCKET_EVIDENCIAS, JSON.stringify(fotos.map((f) => f.ruta)), bytes],
    )
  }
}

/**
 * Un par de conflictos de sincronización de ejemplo (RF-CEN-05): en una bitácora de hace 5 días
 * (ya revisado por el responsable) y en una de hace 3 (pendiente de revisar). En los dos, otro
 * celular mandó una mortalidad distinta con una marca más vieja y quedó la del capturista.
 */
async function insertarConflictos(ctx: ContextoDemo, capturas: FilaCaptura[]): Promise<number> {
  const deAntes = new Set(ctx.centros.filter((c) => c.codigo === 'VER' || c.codigo === 'CDMX').map((c) => c.id))
  const ejemplos: { captura: FilaCaptura; revisado: boolean }[] = []
  for (const [dias, revisado] of [
    [5, true],
    [3, false],
  ] as const) {
    const fecha = new Date(msDeFecha(ctx.hoy) - dias * 86_400_000).toISOString().slice(0, 10)
    const candidata = capturas
      .filter((c) => c.fecha === fecha && deAntes.has(c.centro_id) && (c.codigo === 'R-01' || c.codigo === 'R-02'))
      .sort((a, b) => String(a.parvada_id).localeCompare(String(b.parvada_id)))[0]
    if (candidata) ejemplos.push({ captura: candidata, revisado })
  }

  for (const { captura, revisado } of ejemplos) {
    const campo = captura.codigo === 'R-01' ? 'mortalidad_hembras' : 'mortalidad'
    const valorFinal = Number(captura.datos[campo] ?? 0)
    const centro = ctx.centros.find((c) => c.id === captura.centro_id)
    const otraPersona = centro?.personas.find((p) => p.personaId !== captura.creado_por)?.personaId ?? 'otro'
    const ocurrido = new Date(Date.parse(captura.recibido_en) + 40 * 60_000).toISOString()
    const revisadoEn = revisado ? new Date(msDeFecha(captura.fecha) + (24 + 15) * 3_600_000).toISOString() : null
    await ctx.db.query(
      `insert into public.conflictos_sincronizacion
         (id, captura_id, centro_id, campo, valor_a, valor_b, valor_final, dispositivo_a, dispositivo_b,
          ocurrido_en, revisado_por, revisado_en, creado_en, creado_por, actualizado_en, actualizado_por)
       values ($1::uuid, $2::uuid, $3::uuid, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9,
               $10::timestamptz, $11::uuid, $12::timestamptz, $10::timestamptz, $13::uuid,
               coalesce($12::timestamptz, $10::timestamptz), coalesce($11::uuid, $13::uuid))
       on conflict (id) do nothing`,
      [
        uuidV5(`conflicto|${captura.id}|${campo}`, NAMESPACE_CAPTURAS_DEMO),
        captura.id,
        captura.centro_id,
        campo,
        JSON.stringify(valorFinal),
        JSON.stringify(valorFinal + 2),
        JSON.stringify(valorFinal),
        captura.dispositivo,
        `celular-${otraPersona.slice(0, 8)}`,
        ocurrido,
        revisado ? (centro?.revisor ?? null) : null,
        revisadoEn,
        captura.creado_por,
      ],
    )
  }
  return ejemplos.length
}

/* ------------------------------------------------------------------------------------------
 * Entrada
 * ---------------------------------------------------------------------------------------- */

/**
 * Capturas de las tareas enviadas o revisadas que todavía no tienen captura, desde
 * `ctx.desde` si viene. Regresa cuántas insertó.
 */
export async function generarCapturas(ctx: ContextoDemo): Promise<number> {
  const centrosIds = ctx.centros.map((c) => c.id)
  if (centrosIds.length === 0) return 0

  const plantillas = new Map(
    (
      await filas<PlantillaConCampos>(
        ctx,
        `select id::text as id, codigo, version, campos from public.plantillas_rutina order by codigo, version`,
      )
    ).map((p) => [p.id, p]),
  )
  const conCerradas = await filas<ParvadaDemo>(
    ctx,
    `select id::text as id, centro_id::text as centro_id, area_id::text as area_id, hembras_iniciales, machos_iniciales,
            to_char(fecha_nacimiento, 'YYYY-MM-DD') as nacimiento, to_char(fecha_alta, 'YYYY-MM-DD') as alta, etapa::text as etapa, activa, origen_parvada_id::text as origen
       from public.parvadas where centro_id = any($1::uuid[]) and (activa or cerrada_en is not null) and archivado_en is null order by id`,
    [centrosIds],
  )
  // Una cerrada conserva las bitácoras de cuando tenía aves; lo demás se calcula con las activas.
  const parvadasPorId = new Map(conCerradas.map((p) => [p.id, p]))
  const parvadas = conCerradas.filter((p) => p.activa)
  const areas = await filas<AreaDemo>(
    ctx,
    `select id::text as id, centro_id::text as centro_id, tipo_area
       from public.areas where centro_id = any($1::uuid[]) and activa and archivado_en is null order by id`,
    [centrosIds],
  )
  const tareas = await filas<TareaParaCaptura>(
    ctx,
    `select t.id::text as id, p.codigo, t.centro_id::text as centro_id, c.codigo as centro, t.plantilla_id::text as plantilla_id,
            t.plantilla_version, to_char(t.fecha, 'YYYY-MM-DD') as fecha, t.area_id::text as area_id,
            t.parvada_id::text as parvada_id, t.estado::text as estado,
            (extract(epoch from t.creado_en) * 1000)::float8 as creado_ms, t.creado_por::text as creado_por
       from public.tareas_rutina t
       join public.centros c on c.id = t.centro_id
       join public.plantillas_rutina p on p.id = t.plantilla_id
      where t.centro_id = any($1::uuid[])
        and t.estado in ('enviada', 'revisada')
        and ($2::date is null or t.fecha >= $2::date)
        and not exists (select 1 from public.capturas k where k.tarea_id = t.id)
      order by t.fecha, c.codigo, p.codigo, t.parvada_id, t.area_id`,
    [centrosIds, ctx.desde],
  )

  // Malos días fijos en la última semana (si esas tareas se capturaron): la primera parvada de
  // reproductoras con mortalidad alta hace 2 días, la segunda con postura baja hace 4; la parvada de
  // crecimiento de CDMX con mortalidad alta hace 3; la ponedora de CDMX con postura baja ayer.
  const fijas = new Map<string, Alerta>()
  const haceDias = (n: number) => new Date(msDeFecha(ctx.hoy) - n * 86_400_000).toISOString().slice(0, 10)
  const reproductoras = parvadas.filter((p) => p.etapa === 'reproductora')
  if (reproductoras[0]) fijas.set(`${reproductoras[0].id}|${haceDias(2)}`, 'mortalidad_alta')
  if (reproductoras[1]) fijas.set(`${reproductoras[1].id}|${haceDias(4)}`, 'postura_baja')
  const cdmx = ctx.centros.find((c) => c.codigo === 'CDMX')
  const crecimientoCdmx = parvadas.find((p) => p.centro_id === cdmx?.id && p.etapa !== 'postura' && p.etapa !== 'reproductora')
  if (crecimientoCdmx) fijas.set(`${crecimientoCdmx.id}|${haceDias(3)}`, 'mortalidad_alta')
  const ponedoraCdmx = parvadas.find((p) => p.centro_id === cdmx?.id && p.etapa === 'postura')
  if (ponedoraCdmx?.area_id) fijas.set(`${ponedoraCdmx.area_id}|${haceDias(1)}`, 'postura_baja')

  // Lo que el responsable ve que faltó al firmar: lo esperado en la semana que nadie hizo ni omitió.
  const hechas = new Set(
    (await filas<{ id: string }>(ctx, `select id::text as id from public.tareas_rutina where centro_id = any($1::uuid[]) and estado in ('enviada', 'revisada', 'omitida')`, [centrosIds])).map((t) => t.id),
  )
  const faltaronEn = (centroId: string, corte: string) => {
    let faltan = 0
    for (let d = 1; d <= 7; d++) {
      const fecha = new Date(msDeFecha(corte) - d * 86_400_000).toISOString().slice(0, 10)
      faltan += (ctx.esperadas.get(`${centroId}|${fecha}`) ?? []).filter((id) => !hechas.has(id)).length
    }
    return faltan
  }
  const centroPorId = new Map(ctx.centros.map((c) => [c.id, c]))
  /** Veracruz: normal las dos primeras semanas y luego baja hasta perder una quinta parte. */
  const tendenciaDe = (centroId: string, fecha: string) => {
    const c = centroPorId.get(centroId)
    return c?.codigo === 'VCZ' ? 1 - 0.2 * Math.min(Math.max((diasEntre(c.inicio, fecha) - 14) / 35, 0), 1) : 1
  }

  const tardias = tareasTardias(tareas, ctx.hoy)
  const capturas: FilaCaptura[] = []
  const fotos: { ruta: string; dueno: string | null; ms: number }[] = []

  for (const tarea of tareas) {
    const plantilla = plantillas.get(tarea.plantilla_id)
    if (!plantilla) continue
    const azar = crearAzar(semillaDeTexto(`demo:capturas:${tarea.centro}|${plantilla.codigo}|${tarea.fecha}|${tarea.parvada_id ?? tarea.area_id ?? ''}`))
    const idCaptura = idCapturaDemo(tarea.id)
    // Se capturó sin señal unos minutos antes de que llegara.
    const capturadoMs = tarea.creado_ms - azar.entero(0, 8) * 60_000
    const rutas: string[] = []
    const lugar = tarea.parvada_id ?? tarea.area_id ?? tarea.centro
    const parvada = tarea.parvada_id ? parvadasPorId.get(tarea.parvada_id) : undefined
    const entorno: Entorno = {
      tarea,
      plantilla,
      parvada,
      hembrasDelArea: parvadas
        .filter((p) => tarea.area_id !== null && p.area_id === tarea.area_id)
        .reduce((s, p) => s + p.hembras_iniciales, 0),
      areasDelCentro: areas.filter((a) => a.centro_id === tarea.centro_id),
      alerta: parvada?.origen ? null : alertaDelDia(lugar, tarea.fecha, fijas),
      tendenciaPostura: tendenciaDe(tarea.centro_id, tarea.fecha),
      faltaron: plantilla.codigo === 'R-21' ? faltaronEn(tarea.centro_id, tarea.fecha) : 0,
      capturadoMs,
      foto: (campo) => {
        const ruta = `${tarea.centro_id}/${tarea.fecha.slice(0, 7)}/${uuidV5(`foto|${idCaptura}|${campo}`, NAMESPACE_CAPTURAS_DEMO)}.jpg`
        rutas.push(ruta)
        return ruta
      },
    }
    const datos = limpiar(conCalculados(plantilla, valoresDe(azar, entorno)))
    const tardia = tardias.has(tarea.id)
    const guardadoMs = tardia ? msDeFecha(tarea.fecha) + 36 * 3_600_000 + azar.entero(5, 45) * 60_000 : capturadoMs
    const marca = new Date(guardadoMs).toISOString()
    for (const ruta of rutas) fotos.push({ ruta, dueno: tarea.creado_por, ms: guardadoMs })

    const recibido = new Date(tardia ? guardadoMs + 3 * 60_000 : tarea.creado_ms).toISOString()
    capturas.push({
      id: idCaptura,
      tarea_id: tarea.id,
      centro_id: tarea.centro_id,
      plantilla_id: tarea.plantilla_id,
      plantilla_version: tarea.plantilla_version,
      area_id: tarea.area_id,
      parvada_id: tarea.parvada_id,
      fecha: tarea.fecha,
      datos,
      campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, marca])),
      fotos: rutas,
      capturado_en: marca,
      capturado_inicial_en: marca,
      recibido_en: recibido,
      dispositivo: `celular-${(tarea.creado_por ?? 'sin-persona').slice(0, 8)}`,
      creado_en: recibido,
      creado_por: tarea.creado_por,
      actualizado_en: recibido,
      actualizado_por: tarea.creado_por,
      codigo: plantilla.codigo,
    })
  }

  // Una racha (datos por revisar): una parvada de reproductoras de Veranda, sin malos días, repite los mismos números en sus últimas 4 bitácoras de antes de hoy.
  const veranda = ctx.centros.find((c) => c.codigo === 'VER')
  const repetida = reproductoras.find((p) => p.centro_id === veranda?.id && ![...fijas.keys()].some((k) => k.startsWith(p.id)))
  const racha = capturas.filter((c) => c.codigo === 'R-01' && c.parvada_id === repetida?.id && c.fecha < ctx.hoy).slice(-4)
  for (const c of racha.slice(1)) {
    const { foto, observaciones } = c.datos
    c.datos = limpiar({ ...racha[0]!.datos, foto, observaciones } as ValoresCaptura)
    c.campos_actualizados_en = Object.fromEntries(Object.keys(c.datos).map((k) => [k, c.capturado_en]))
  }

  await insertarFilas(ctx.db, 'public.capturas', COLUMNAS_CAPTURA, capturas.map((c) => ({ ...c })), 'on conflict (id) do nothing')
  await insertarFotos(ctx, fotos)
  await insertarConflictos(ctx, capturas)
  return capturas.length
}
