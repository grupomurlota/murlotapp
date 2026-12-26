/**
 * Bloque 3 · Operación diaria INVENTADA del modo demostración (docs/TECNICO-PILOTO.md §10).
 *
 * Las rutinas por evento entran como capturas (igual que desde el celular) y las vistas de la
 * migración 0007 las leen:
 *
 * - R-07 movimientos, sin dejar ninguna parvada sin cuadrar: un traslado, una salida a cliente y
 *   descartes; en Veranda, 60 aves separadas en otra parvada, un conteo con dos aves más que las
 *   calculadas, y una parvada que salió completa a CDMX y se cerró. `agregarParvadasConHistoria` da de
 *   alta la separada y la cerrada antes de generar las rutinas.
 * - R-05 vacunas: las dosis del plan provisional que tocaron en el historial, menos una reciente en
 *   Veranda que queda vencida (para ver el aviso). Las de antes de usar la app van como «ya se aplicó»
 *   (R-27): si no, cada parvada adulta arrastraría meses de vacunas sin registro.
 * - R-04 lotes de incubación en Veranda y Veracruz: carga los jueves, nacedora a los 19 (martes) y
 *   eclosión a los 21; cada lote es una sola captura que se fue completando.
 * - R-08 inventario de las últimas semanas: conteo los lunes y entradas en bultos; CDMX queda con pocos
 *   días de alimento (para la alerta del bloque 4) y los demás con suficiente; Veranda, con tres
 *   ingredientes contados.
 * - R-14 salidas de vehículo en CDMX con kilometraje que siempre sube, y de vez en cuando salta porque faltó anotar un
 *   viaje (datos por revisar); catálogo de vehículos.
 * - R-15 entregas y R-16 acopio de cuatro productores inventados (uno con merma que sube).
 * - Caja chica: SOLO en finanzas.movimientos_caja, montos pequeños inventados, de las últimas semanas.
 * - Pendientes del centro: cinco abiertos y dos cerrados en Veranda, y uno por enviar en CDMX, con su
 *   historia y sin fotos.
 * - Visitas al centro: dos en Veranda, una sin salida anotada.
 *
 * Reglas de `datos.ts`: todo inventado; determinista (semillas por texto, ids UUID v5); respeta
 * `ctx.desde`; corre como superusuario con los disparadores apagados.
 */
import { aplicarCambios, type CambioIncidencia, type Incidencia } from '../dominio/incidencias'
import { uuidV5 } from '../routines/tareas'
import { crearAzar, semillaDeTexto, type Azar } from './azar'
import type { ContextoDemo } from './datos'
import { insertarFotos } from './datosCapturas'
import { insertarFilas } from './datosInsertar'

/** Espacio de nombres (UUID v5) de los ids del bloque 3. No cambia. */
const NAMESPACE_OPERACION_DEMO = '2d6c1f0a-7b3e-4c59-a8d1-5e4f3a2b1c90'

const ZONA_MX = '-06:00'

/** Desde aquí se acumula el kilometraje inventado de los vehículos. */
const EPOCA_KM = '2026-01-01'

export interface Captura {
  id: string
  centroId: string
  codigo: string
  fecha: string
  /** Solo si la rutina pide un área: la app manda el lugar aparte de los datos. */
  areaId?: string
  parvadaId: string | null
  datos: Record<string, unknown>
  /** Marca ISO por campo (por omisión, la de `capturadoEn`). */
  marcas?: Record<string, string>
  capturadoEn: string
  creadoPor: string | null
  fotos: string[]
}

export function idOperacion(texto: string): string {
  return uuidV5(texto, NAMESPACE_OPERACION_DEMO)
}

const id = idOperacion

function msDeFecha(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number)
  return Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)
}

function sumar(fecha: string, dias: number): string {
  return new Date(msDeFecha(fecha) + dias * 86_400_000).toISOString().slice(0, 10)
}

function diaSemana(fecha: string): number {
  return new Date(msDeFecha(fecha)).getUTCDay()
}

function marca(fecha: string, hora: number, minuto = 0): string {
  return `${fecha}T${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:00${ZONA_MX}`
}

function iso(marcaMx: string): string {
  return new Date(marcaMx).toISOString()
}

async function filas<T>(ctx: ContextoDemo, sql: string, params?: unknown[]): Promise<T[]> {
  return (await ctx.db.query(sql, params)).rows as T[]
}

function persona(ctx: ContextoDemo, centroId: string, roles: string[]): string | null {
  const c = ctx.centros.find((x) => x.id === centroId)
  for (const rol of roles) {
    const p = c?.personas.find((x) => x.rol === rol)
    if (p) return p.personaId
  }
  return c?.revisor ?? null
}

/* ------------------------------------------------------------------------------------------ */

interface ParvadaFila {
  id: string
  centro_id: string
  codigo: string
  area_id: string | null
  hembras_iniciales: number
  nacimiento: string
  etapa: string
  /** Parvada de la que se separó y desde qué día está en la app. */
  origen: string | null
  alta: string | null
}

/**
 * Ids fijos, sin fecha: aunque la base se ponga al día muchas veces, estos movimientos pasan una sola
 * vez. La parvada separada lleva el id de la captura que la creó.
 */
const ID_SEPARACION = id('r07|separar|VER')
const ID_PARVADA_CERRADA = id('parvada|cerrada|VER')

/** Días antes de hoy (la primera vez) en que se separaron las aves y en que se cerró la parvada. */
const DIAS_SEPARACION = -10
const DIAS_CIERRE = -6
const AVES_SEPARADAS = 60
const MOTIVO_CIERRE = 'Se fue completa a otro centro'

/** Parvada de crecimiento de Veranda a la que le pasan casi todos los movimientos. */
const esCrecimientoDe = (centroId: string) => (p: ParvadaFila) => p.centro_id === centroId && p.etapa === 'crecimiento' && p.origen === null

async function leerParvadas(ctx: ContextoDemo, centros: string[]): Promise<ParvadaFila[]> {
  return filas<ParvadaFila>(
    ctx,
    `select id::text as id, centro_id::text as centro_id, codigo, area_id::text as area_id, hembras_iniciales,
            to_char(fecha_nacimiento, 'YYYY-MM-DD') as nacimiento, etapa::text as etapa,
            origen_parvada_id::text as origen, to_char(fecha_alta, 'YYYY-MM-DD') as alta
       from public.parvadas where centro_id = any($1::uuid[]) and activa and archivado_en is null order by codigo`,
    [centros],
  )
}

/** Corrales activos de un centro, por nombre. */
async function leerCorrales(ctx: ContextoDemo, centroId: string): Promise<string[]> {
  const corrales = await filas<{ id: string }>(
    ctx,
    `select id::text as id from public.areas
      where centro_id = $1::uuid and tipo_area = 'corral' and activa and archivado_en is null order by nombre`,
    [centroId],
  )
  return corrales.map((c) => c.id)
}

/**
 * Da de alta la parvada separada y la que ya se cerró, como las dejarían los disparadores (que aquí
 * van apagados). Va antes que las rutinas, para que tengan sus bitácoras. Si ya existen no las toca:
 * la persona pudo editarlas o anular el cierre.
 */
export async function agregarParvadasConHistoria(ctx: ContextoDemo): Promise<void> {
  const ver = ctx.centros.find((c) => c.codigo === 'VER')
  if (!ver) return
  const responsable = persona(ctx, ver.id, ['responsable_centro'])
  const corrales = await leerCorrales(ctx, ver.id)

  const origen = (await leerParvadas(ctx, [ver.id])).find(esCrecimientoDe(ver.id))
  const libres = corrales.filter((c) => c !== origen?.area_id)
  if (origen && libres[0]) {
    const f = sumar(ctx.hoy, DIAS_SEPARACION)
    await ctx.db.query(
      `insert into public.parvadas (id, centro_id, area_id, linea_id, codigo, lote_origen, fecha_nacimiento, hembras_iniciales,
                                    machos_iniciales, etapa, destino, origen_parvada_id, fecha_alta,
                                    creado_en, creado_por, actualizado_en, actualizado_por)
       select $1::uuid, p.centro_id, $2::uuid, p.linea_id, p.codigo || '-B', p.lote_origen, p.fecha_nacimiento, $3, 0,
              p.etapa, p.destino, p.id, $4::date, $5::timestamptz, $6::uuid, $5::timestamptz, $6::uuid
         from public.parvadas p where p.id = $7::uuid
       on conflict (id) do nothing`,
      [ID_SEPARACION, libres[0], AVES_SEPARADAS, f, marca(f, 9, 33), responsable, origen.id],
    )
  }
  const corralCerrada = libres[1] ?? libres[0]
  if (corralCerrada) {
    const f = sumar(ctx.hoy, DIAS_CIERRE)
    await ctx.db.query(
      `insert into public.parvadas (id, centro_id, area_id, linea_id, codigo, lote_origen, fecha_nacimiento, hembras_iniciales,
                                    machos_iniciales, etapa, destino, activa, fecha_alta, cerrada_en, motivo_cierre,
                                    creado_en, creado_por, actualizado_en, actualizado_por)
       select $1::uuid, $2::uuid, $3::uuid, (select l.id from public.lineas_geneticas l where l.nombre = 'Coral'),
              'CRE-2026-36', 'DEMO-INC-2026-36', '2026-09-07', 420, 0, 'crecimiento', 'propia', false, '2026-09-07', $4::date, $5,
              $6::timestamptz, $7::uuid, $8::timestamptz, $7::uuid
       on conflict (id) do nothing`,
      [ID_PARVADA_CERRADA, ver.id, corralCerrada, f, MOTIVO_CIERRE, marca('2026-09-07', 9), responsable, marca(f, 10, 33)],
    )
  }
}

const PRODUCTORES = ['Rancho El Mezquite (inventado)', 'Granja Tres Arroyos (inventada)', 'Familia Ocampo (inventada)', 'Avícola La Loma (inventada)'] as const
const CLIENTES = ['Granja San Isidro (inventada)', 'Cooperativa El Roble (inventada)', 'Tienda Don Lalo (inventada)'] as const
const CONCEPTOS: readonly { concepto: string; categoria: string; min: number; max: number }[] = [
  { concepto: 'Garrafones de agua', categoria: 'servicios', min: 60, max: 180 },
  { concepto: 'Cloro y jabón', categoria: 'limpieza', min: 80, max: 250 },
  { concepto: 'Tornillería para corral', categoria: 'mantenimiento', min: 50, max: 300 },
  { concepto: 'Gasolina de la motobomba', categoria: 'combustible', min: 150, max: 500 },
  { concepto: 'Libreta y plumas', categoria: 'papeleria', min: 30, max: 120 },
]

/** Un número de aves como lo manda la app: por sexo y con su total. Las de crecimiento son todas hembras. */
const soloHembras = (hembras: number) => ({ hembras, machos: 0, aves: hembras })

/** Hembras que calcula el libro justo antes de ese momento. */
async function hembrasAntesDe(ctx: ContextoDemo, parvadaId: string, marcaMx: string): Promise<number> {
  const [saldo] = await filas<{ hembras: number }>(
    ctx,
    `select coalesce((select l.saldo_hembras from public.libro_aves(p.id) l
                       where l.fecha < $2::date or (l.fecha = $2::date and l.orden < $3::timestamptz)
                       order by l.fecha desc, l.orden desc, l.captura_id desc limit 1), p.hembras_iniciales) as hembras
       from public.parvadas p where p.id = $1::uuid`,
    [parvadaId, marcaMx.slice(0, 10), marcaMx],
  )
  return Math.max(saldo?.hembras ?? 0, 0)
}

type PlantillasPorCodigo = ReadonlyMap<string, { id: string; version: number }>

/** La plantilla vigente de cada rutina, por código. */
export async function leerPlantillas(ctx: ContextoDemo): Promise<PlantillasPorCodigo> {
  const vigentes = await filas<{ codigo: string; id: string; version: number }>(
    ctx,
    `select codigo, id::text as id, version from public.plantillas_rutina where vigente order by codigo, version`,
  )
  return new Map(vigentes.map((p) => [p.codigo, p]))
}

const COLUMNAS_CAPTURA = [
  ['id', 'uuid'], ['centro_id', 'uuid'], ['plantilla_id', 'uuid'], ['plantilla_version', 'integer'], ['area_id', 'uuid'], ['parvada_id', 'uuid'],
  ['fecha', 'date'], ['datos', 'jsonb'], ['campos_actualizados_en', 'jsonb'], ['fotos', 'text[]'], ['capturado_en', 'timestamptz'],
  ['capturado_inicial_en', 'timestamptz'], ['recibido_en', 'timestamptz'], ['dispositivo', 'text'], ['creado_en', 'timestamptz'],
  ['creado_por', 'uuid'], ['actualizado_en', 'timestamptz'], ['actualizado_por', 'uuid'],
] as const

/** Guarda las que tocan según `ctx.desde` y dice cuántas son. Solo un lote ya guardado se actualiza. */
export async function insertarCapturas(ctx: ContextoDemo, plantillas: PlantillasPorCodigo, capturas: Captura[]): Promise<number> {
  const { desde } = ctx
  const nuevas = capturas.filter((c) => !desde || c.fecha >= desde || (c.codigo === 'R-04' && sumar(c.fecha, 21) >= desde))
  const comoFilas = (lista: Captura[]) =>
    lista.flatMap((c) => {
      const p = plantillas.get(c.codigo)
      if (!p) return []
      const m = iso(c.capturadoEn)
      const recibido = new Date(Date.parse(m) + 3 * 60_000).toISOString()
      return [{
        id: c.id, centro_id: c.centroId, plantilla_id: p.id, plantilla_version: p.version, area_id: c.areaId ?? null, parvada_id: c.parvadaId,
        fecha: c.fecha, datos: c.datos, campos_actualizados_en: c.marcas ?? Object.fromEntries(Object.keys(c.datos).map((k) => [k, m])),
        fotos: c.fotos, capturado_en: m, capturado_inicial_en: m, recibido_en: recibido, dispositivo: 'celular-demo',
        creado_en: recibido, creado_por: c.creadoPor, actualizado_en: recibido, actualizado_por: c.creadoPor,
      }]
    })
  const esLote = (c: Captura) => c.codigo === 'R-04'
  await insertarFilas(ctx.db, 'public.capturas', COLUMNAS_CAPTURA, comoFilas(nuevas.filter((c) => !esLote(c))), 'on conflict (id) do nothing')
  await insertarFilas(
    ctx.db, 'public.capturas', COLUMNAS_CAPTURA, comoFilas(nuevas.filter(esLote)),
    `on conflict (id) do update set area_id = excluded.area_id, datos = excluded.datos, campos_actualizados_en = excluded.campos_actualizados_en
       where public.capturas.dispositivo = 'celular-demo'`,
  )
  return nuevas.length
}

/* ------------------------------------------------------------------------------------------
 * Pendientes del centro
 * ---------------------------------------------------------------------------------------- */

const COLUMNAS_COMUNES = [['creado_en', 'timestamptz'], ['creado_por', 'uuid'], ['actualizado_en', 'timestamptz'], ['actualizado_por', 'uuid']] as const
const COLUMNAS_INCIDENCIA = [
  ['id', 'uuid'], ['centro_id', 'uuid'], ['categoria', 'text'], ['texto', 'text'], ['cantidad', 'text'], ['para_el', 'date'],
  ['prioridad', 'text'], ['le_toca_a', 'text'], ['estado', 'text'], ['abierta_el', 'date'], ['cerrada_el', 'date'], ...COLUMNAS_COMUNES,
] as const
const COLUMNAS_CAMBIO = [
  ['id', 'uuid'], ['incidencia_id', 'uuid'], ['centro_id', 'uuid'], ['estado', 'text'], ['prioridad', 'text'], ['le_toca_a', 'text'],
  ['nota', 'text'], ['hecho_en', 'timestamptz'], ...COLUMNAS_COMUNES,
] as const

/** Un cambio inventado: hace cuántos días, a qué hora y quién. */
type CambioDemo = Partial<Pick<CambioIncidencia, 'estado' | 'prioridad' | 'le_toca_a' | 'nota'>> & { dias: number; hora: number; quien: string | null }

interface PendienteDemo extends Pick<Incidencia, 'categoria' | 'texto' | 'le_toca_a'> {
  clave: string
  centroId: string
  quien: string | null
  /** Hace cuántos días se anotó. */
  dias: number
  cantidad?: string
  /** Para cuándo se necesita, en días desde hoy. */
  paraEl?: number
  cambios?: CambioDemo[]
}

/**
 * Pendientes del centro con su historia. Los disparadores van apagados, así que el estado final se calcula aquí
 * con la misma regla del celular. Ids fijos, sin fecha: entran una sola vez y lo que la persona les haga se respeta.
 */
async function agregarPendientes(ctx: ContextoDemo, ver: string, cdmx: string): Promise<number> {
  const [compras] = await filas<{ id: string }>(
    ctx,
    `select persona_id::text as id from public.membresias where rol = 'compras' and centro_id is null order by persona_id limit 1`,
  )
  const responsable = persona(ctx, ver, ['responsable_centro'])
  const campo = persona(ctx, ver, ['campo'])
  const deCompras = compras?.id ?? responsable
  const lista: PendienteDemo[] = [
    {
      clave: 'VER|bomba', centroId: ver, categoria: 'equipo', texto: 'La bomba de agua se apaga sola. Estamos llenando los bebederos con cubeta.', le_toca_a: 'centro', quien: campo, dias: 2,
      cambios: [{ dias: 1, hora: 8, quien: responsable, prioridad: 'urgente', nota: 'Hoy se apagó tres veces. Ya llamé al técnico.' }],
    },
    {
      clave: 'VER|cajas', centroId: ver, categoria: 'abasto', texto: 'Cajas para huevo', cantidad: '4 paquetes', paraEl: 3, le_toca_a: 'compras', quien: responsable, dias: 6,
      cambios: [{ dias: 2, hora: 11, quien: deCompras, estado: 'en_atencion', nota: 'Salen con la próxima entrega.' }],
    },
    { clave: 'VER|charolas', centroId: ver, categoria: 'envio', texto: 'Enviar a CDMX las charolas vacías', cantidad: '10 paquetes', paraEl: -1, le_toca_a: 'logistica', quien: responsable, dias: 4 },
    {
      clave: 'VER|malla', centroId: ver, categoria: 'mantenimiento', texto: 'Se soltó la malla del corral de crecimiento', le_toca_a: 'centro', quien: campo, dias: 9,
      cambios: [{ dias: 8, hora: 9, quien: campo, nota: 'La amarré con alambre mientras se repara.' }],
    },
    { clave: 'VER|patas', centroId: ver, categoria: 'sanitaria', texto: 'Dos aves caminan poco. ¿Pueden revisarles las patas?', le_toca_a: 'mvz', quien: campo, dias: 1 },
    {
      clave: 'VER|etiquetas', centroId: ver, categoria: 'abasto', texto: 'Etiquetas para las cajas', cantidad: '2 rollos', le_toca_a: 'compras', quien: responsable, dias: 12,
      cambios: [
        { dias: 9, hora: 12, quien: deCompras, estado: 'en_atencion' },
        { dias: 4, hora: 10, quien: responsable, estado: 'resuelta', nota: 'Llegaron completas.' },
      ],
    },
    {
      clave: 'VER|letreros', centroId: ver, categoria: 'otra', texto: 'Pintar los letreros de las casetas', le_toca_a: 'centro', quien: campo, dias: 11,
      cambios: [{ dias: 5, hora: 16, quien: responsable, estado: 'cancelada', nota: 'Se van a cambiar por letreros nuevos.' }],
    },
    { clave: 'CDMX|cal', centroId: cdmx, categoria: 'envio', texto: 'Enviar cal hidratada a Veranda', cantidad: '3 bultos', paraEl: 2, le_toca_a: 'logistica', quien: persona(ctx, cdmx, ['responsable_centro']), dias: 3 },
  ]

  const incidencias: Record<string, unknown>[] = []
  const cambios: Record<string, unknown>[] = []
  for (const { clave, centroId, quien, dias, paraEl, cantidad, cambios: suyos = [], ...resto } of lista) {
    const abiertaEl = sumar(ctx.hoy, -dias)
    const alta: Incidencia = {
      ...resto, id: id(`pendiente|${clave}`), centro_id: centroId, area_id: null, cantidad: cantidad ?? null, para_el: paraEl === undefined ? null : sumar(ctx.hoy, paraEl),
      prioridad: 'normal', estado: 'abierta', foto_ruta: null, abierta_el: abiertaEl, cerrada_el: null, creado_por: quien,
    }
    const historia = suyos.map((c, i): CambioIncidencia => ({
      id: id(`pendiente|${clave}|cambio|${i}`), incidencia_id: alta.id, centro_id: centroId, estado: c.estado ?? null, prioridad: c.prioridad ?? null,
      le_toca_a: c.le_toca_a ?? null, nota: c.nota ?? null, hecho_en: iso(marca(sumar(ctx.hoy, -c.dias), c.hora)), creado_por: c.quien,
    }))
    const creadoEn = marca(abiertaEl, 10, 5)
    // Una nota no cambia el pendiente.
    const ultimo = historia.filter((c) => c.estado || c.prioridad || c.le_toca_a).at(-1)
    incidencias.push({ ...aplicarCambios(alta, historia), creado_en: creadoEn, actualizado_en: ultimo?.hecho_en ?? creadoEn, actualizado_por: ultimo?.creado_por ?? quien })
    for (const c of historia) cambios.push({ ...c, creado_en: c.hecho_en, actualizado_en: c.hecho_en, actualizado_por: c.creado_por })
  }
  await insertarFilas(ctx.db, 'public.incidencias', COLUMNAS_INCIDENCIA, incidencias, 'on conflict (id) do nothing')
  await insertarFilas(ctx.db, 'public.incidencias_cambios', COLUMNAS_CAMBIO, cambios, 'on conflict (id) do nothing')
  return incidencias.length + cambios.length
}

/** Dos visitas INVENTADAS: una de hace 6 días sin salida y la de ayer, que venía de otra granja. */
async function agregarVisitas(ctx: ContextoDemo, centroId: string): Promise<number> {
  const quien = persona(ctx, centroId, ['responsable_centro'])
  const visita = (hace: number, hora: number, datos: Record<string, unknown>) => {
    const fecha = sumar(ctx.hoy, -hace)
    const entro = iso(marca(fecha, hora, 40))
    return { id: id(`visita|${centroId}|${fecha}`), centro_id: centroId, ...datos, entro_en: entro, creado_en: entro, creado_por: quien, actualizado_en: entro, actualizado_por: quien }
  }
  const visitas = [
    visita(6, 9, { nombre: 'Ernesto Ejemplo', viene_de: 'Transportes Inventados', otra_granja: 'no', desinfeccion: true }),
    visita(1, 10, { nombre: 'Lucía Muestra', viene_de: 'Laboratorio Ficticio', otra_granja: 'si', ultima_granja: 'Granja Imaginaria', ultima_granja_el: sumar(ctx.hoy, -3), desinfeccion: true }),
  ]
  const comunes = [['creado_en', 'timestamptz'], ['creado_por', 'uuid'], ['actualizado_en', 'timestamptz'], ['actualizado_por', 'uuid']] as const
  await insertarFilas(ctx.db, 'public.visitas_centro', [
    ['id', 'uuid'], ['centro_id', 'uuid'], ['nombre', 'text'], ['viene_de', 'text'], ['otra_granja', 'text'], ['ultima_granja', 'text'],
    ['ultima_granja_el', 'date'], ['desinfeccion', 'boolean'], ['entro_en', 'timestamptz'], ...comunes,
  ], visitas, 'on conflict (id) do nothing')
  const { id: visitaId, ...ayer } = visitas[1]!
  const salio = iso(marca(sumar(ctx.hoy, -1), 12, 15))
  await insertarFilas(ctx.db, 'public.visitas_centro_salidas', [
    ['id', 'uuid'], ['visita_id', 'uuid'], ['centro_id', 'uuid'], ['salio_en', 'timestamptz'], ...comunes,
  ], [{ ...ayer, id: id(`visita-salida|${visitaId}`), visita_id: visitaId, salio_en: salio, creado_en: salio, actualizado_en: salio }], 'on conflict (id) do nothing')
  return 3
}

/** Días hacia atrás de lo que solo se mira de cerca: la bodega y la caja chica. */
const DIAS_RECIENTES = 42

export async function generarOperacion(ctx: ContextoDemo): Promise<number> {
  const ver = ctx.centros.find((c) => c.codigo === 'VER')
  const cdmx = ctx.centros.find((c) => c.codigo === 'CDMX')
  if (!ver || !cdmx) return 0
  const hoy = ctx.hoy
  const desde = ctx.desde
  const inicio = cdmx.inicio
  const reciente = (centro: { inicio: string }) => [centro.inicio, sumar(hoy, -DIAS_RECIENTES)].sort().at(-1)!
  // Una semilla por cosa (no por día de inicio): la base se pone al día cada día y lo ya insertado
  // debe seguir cuadrando con lo nuevo.
  const az = (clave: string): Azar => crearAzar(semillaDeTexto(`demo:operacion:${clave}`))

  const plantillas = await leerPlantillas(ctx)
  const idsCentros = ctx.centros.map((c) => c.id)
  const parvadas = await leerParvadas(ctx, idsCentros)
  const areas = await filas<{ id: string; centro_id: string; nombre: string; tipo_area: string }>(
    ctx,
    `select id::text as id, centro_id::text as centro_id, nombre, tipo_area from public.areas
      where centro_id = any($1::uuid[]) and activa and archivado_en is null order by nombre`,
    [idsCentros],
  )
  const capturas: Captura[] = []
  const fotos: { ruta: string; dueno: string | null; ms: number }[] = []
  const foto = (centroId: string, fecha: string, clave: string, dueno: string | null, ms: number) => {
    const ruta = `${centroId}/${fecha.slice(0, 7)}/${id(`foto|${clave}`)}.jpg`
    fotos.push({ ruta, dueno, ms })
    return ruta
  }

  // R-07 · Movimientos -----------------------------------------------------------------------
  const creVer = parvadas.find(esCrecimientoDe(ver.id))
  const creCdmx = parvadas.find(esCrecimientoDe(cdmx.id))
  const respVer = persona(ctx, ver.id, ['responsable_centro'])
  const respCdmx = persona(ctx, cdmx.id, ['responsable_centro'])
  if (creVer?.area_id) {
    const otro = areas.find((a) => a.centro_id === ver.id && a.tipo_area === 'corral' && a.id !== creVer.area_id)
    if (otro) {
      const f = sumar(hoy, -20)
      capturas.push({ id: id(`r07|traslado|${creVer.id}|${f}`), centroId: ver.id, codigo: 'R-07', fecha: f, parvadaId: creVer.id, datos: { parvada: creVer.id, tipo: 'traslado', de_corral: otro.id, a_corral: creVer.area_id }, capturadoEn: marca(f, 9, 15), creadoPor: respVer, fotos: [] })
    }
    const f2 = sumar(hoy, -5)
    const ruta = foto(ver.id, f2, `r07|salida|${creVer.id}`, respVer, Date.parse(marca(f2, 7, 40)))
    capturas.push({ id: id(`r07|salida|${creVer.id}|${f2}`), centroId: ver.id, codigo: 'R-07', fecha: f2, parvadaId: creVer.id, datos: { parvada: creVer.id, tipo: 'salida_cliente', de_corral: creVer.area_id, ...soloHembras(40), cliente_granja: CLIENTES[0], foto_salida: ruta }, capturadoEn: marca(f2, 7, 40), creadoPor: respVer, fotos: [ruta] })
  }
  if (creCdmx?.area_id) {
    for (const [dias, aves] of [[-12, 12], [-4, 6]] as const) {
      const f = sumar(hoy, dias)
      capturas.push({ id: id(`r07|descarte|${creCdmx.id}|${f}`), centroId: cdmx.id, codigo: 'R-07', fecha: f, parvadaId: creCdmx.id, datos: { parvada: creCdmx.id, tipo: 'descarte', de_corral: creCdmx.area_id, ...soloHembras(aves) }, capturadoEn: marca(f, 8, 30), creadoPor: respCdmx, fotos: [] })
    }
  }
  const [separada] = await filas<{ origen: string; de: string | null; a: string | null }>(
    ctx,
    `select o.id::text as origen, o.area_id::text as de, n.area_id::text as a
       from public.parvadas n join public.parvadas o on o.id = n.origen_parvada_id where n.id = $1::uuid`,
    [ID_SEPARACION],
  )
  if (separada) {
    const f = sumar(hoy, DIAS_SEPARACION)
    capturas.push({ id: ID_SEPARACION, centroId: ver.id, codigo: 'R-07', fecha: f, parvadaId: separada.origen, datos: { parvada: separada.origen, tipo: 'separar', de_corral: separada.de, a_corral: separada.a, ...soloHembras(AVES_SEPARADAS) }, capturadoEn: marca(f, 9, 30), creadoPor: respVer, fotos: [] })
  }

  // El conteo y la salida completa parten de lo que el libro calcula hasta ese momento, así que lo
  // anterior ya debe estar guardado.
  let insertadas = await insertarCapturas(ctx, plantillas, capturas.splice(0))
  if (separada) {
    const enConteo = marca(sumar(hoy, -3), 8)
    const saldo = await hembrasAntesDe(ctx, separada.origen, enConteo)
    capturas.push({ id: id('r07|conteo|VER'), centroId: ver.id, codigo: 'R-07', fecha: enConteo.slice(0, 10), parvadaId: separada.origen, datos: { parvada: separada.origen, tipo: 'conteo', ...soloHembras(saldo + 2), motivo: 'Conteo de la semana' }, capturadoEn: enConteo, creadoPor: respVer, fotos: [] })
  }
  const [cerrada] = await filas<{ area: string }>(ctx, `select area_id::text as area from public.parvadas where id = $1::uuid`, [ID_PARVADA_CERRADA])
  if (cerrada) {
    const enSalida = marca(sumar(hoy, DIAS_CIERRE), 10)
    const f = enSalida.slice(0, 10)
    const saldo = await hembrasAntesDe(ctx, ID_PARVADA_CERRADA, enSalida)
    const comun = { centroId: ver.id, codigo: 'R-07', fecha: f, parvadaId: ID_PARVADA_CERRADA, creadoPor: respVer, fotos: [] }
    capturas.push(
      { ...comun, id: id('r07|salida_centro|VER'), datos: { parvada: ID_PARVADA_CERRADA, tipo: 'salida_centro', de_corral: cerrada.area, ...soloHembras(saldo), centro_destino: cdmx.id }, capturadoEn: enSalida },
      { ...comun, id: id('r07|cierre|VER'), datos: { parvada: ID_PARVADA_CERRADA, tipo: 'cierre', motivo: MOTIVO_CIERRE }, capturadoEn: marca(f, 10, 30) },
    )
  }

  // R-05 · Vacunas ---------------------------------------------------------------------------
  const plan = await filas<{ vacuna: string; via: string | null; semana_edad: number }>(
    ctx,
    `select vacuna, via, semana_edad from public.planes_vacunacion where activo and linea_id is null order by semana_edad, vacuna`,
  )
  for (const p of parvadas) {
    const centro = ctx.centros.find((c) => c.id === p.centro_id)
    if (!centro) continue
    const pasadas = plan.map((d) => ({ ...d, fecha: sumar(p.nacimiento, d.semana_edad * 7) })).filter((d) => d.fecha < hoy)
    // Lo de antes de empezar con la app se declara el primer día; a una separada le cuenta lo de su origen.
    if (p.origen === null) {
      for (const d of pasadas.filter((x) => x.fecha < centro.inicio)) {
        capturas.push({
          id: id(`r27|${p.id}|${d.vacuna}|${d.semana_edad}`),
          centroId: p.centro_id,
          codigo: 'R-27',
          fecha: centro.inicio,
          parvadaId: p.id,
          datos: { parvada: p.id, vacuna: d.vacuna, semana_plan: d.semana_edad, decision: 'ya_aplicada', fecha_aplicacion: d.fecha },
          capturadoEn: marca(centro.inicio, 12, d.semana_edad),
          creadoPor: persona(ctx, p.centro_id, ['responsable_centro']),
          fotos: [],
        })
      }
    }
    const dosis = pasadas.filter((d) => d.fecha >= centro.inicio)
    // La dosis más reciente de la parvada de crecimiento de Veranda queda sin registrar (vencida); en la
    // que se separó de ella, también.
    const pendiente = creVer && (p.id === creVer.id || p.origen === creVer.id) ? dosis.at(-1) : undefined
    for (const d of dosis) {
      if (d === pendiente) continue
      // Lo de antes de separarse se le puso a la parvada de origen.
      if (p.origen !== null && p.alta !== null && d.fecha < p.alta) continue
      const f = diaSemana(d.fecha) === 0 ? sumar(d.fecha, 1) : d.fecha
      if (f >= hoy) continue
      const quien = persona(ctx, p.centro_id, ['responsable_centro'])
      const azar = az(`r05|${p.id}|${d.vacuna}|${d.semana_edad}`)
      const ruta = foto(p.centro_id, f, `r05|${p.id}|${d.vacuna}|${d.semana_edad}`, quien, Date.parse(marca(f, 10)))
      capturas.push({
        id: id(`r05|${p.id}|${d.vacuna}|${d.semana_edad}`),
        centroId: p.centro_id,
        codigo: 'R-05',
        fecha: f,
        parvadaId: p.id,
        datos: { parvada: p.id, vacuna: d.vacuna, via: d.via ?? 'agua', frascos: Math.max(1, Math.ceil(p.hembras_iniciales / 500)), lote_biologico: `DEMO-${d.vacuna.slice(0, 3).toUpperCase()}-${azar.entero(100, 999)}`, aves_vacunadas: p.hembras_iniciales - azar.entero(10, 30), foto_frasco: ruta },
        capturadoEn: marca(f, 10, azar.entero(0, 50)),
        creadoPor: quien,
        fotos: [ruta],
      })
    }
  }

  // R-04 · Lotes de incubación (Veranda y Veracruz) -------------------------------------------
  const conLotes = ctx.centros.filter((c) => c.codigo === 'VER' || c.codigo === 'VCZ')
  for (const [centro, f] of conLotes.flatMap((c) => [...ctx.diasPasados, hoy].map((dia) => [c, dia] as const))) {
    const incubadoras = areas.filter((a) => a.centro_id === centro.id && a.tipo_area === 'incubadora')
    if (f < centro.inicio || diaSemana(f) !== 4 || incubadoras.length === 0) continue
    const clave = centro === ver ? f : `${centro.codigo}|${f}`
    // Se alterna por semana del calendario: un lote no cambia de incubadora cuando la base se pone al día.
    const semana = Math.floor(msDeFecha(f) / (7 * 86_400_000))
    const inc = incubadoras[semana % incubadoras.length]
    const nac = incubadoras[(semana + 1) % incubadoras.length]
    if (!inc || !nac) continue
    const a = crearAzar(semillaDeTexto(`demo:lote:${clave}`))
    const huevos = (centro === ver ? a.entero(8, 12) : a.entero(6, 9)) * 100
    const descartados = a.entero(5, 30)
    const aNacedora = huevos - descartados
    const mCarga = marca(f, 8, 20)
    const datos: Record<string, unknown> = { incubadora: inc.id, fecha_ingreso: f, hora_ingreso: '08:20', huevos_ingresados: huevos, linea: a.elegir(['domi', 'tetra', 'coral']) }
    const marcas: Record<string, string> = Object.fromEntries(Object.keys(datos).map((k) => [k, iso(mCarga)]))
    const fNac = sumar(f, 19)
    if (fNac <= hoy) {
      Object.assign(datos, { nacedora: nac.id, fecha_nacedora: fNac, descartados, huevos_a_nacedora: aNacedora })
      for (const k of ['nacedora', 'fecha_nacedora', 'descartados', 'huevos_a_nacedora']) marcas[k] = iso(marca(fNac, 9))
    }
    const fEcl = sumar(f, 21)
    if (fEcl <= hoy) {
      const vivos = Math.round(huevos * (a.entero(76, 88) / 100))
      const muertos = a.entero(10, 40)
      const noNacidos = aNacedora - vivos - muertos
      const hembras = Math.round(vivos * 0.5)
      Object.assign(datos, { fecha_eclosion: fEcl, nacidos_vivos: vivos, nacidos_muertos: muertos, no_nacidos: Math.max(noNacidos, 0), hembras, machos: vivos - hembras, resultado_total: vivos + muertos + Math.max(noNacidos, 0), sexados: vivos, porcentaje_nacimiento: Math.round((vivos / aNacedora) * 1000) / 10, porcentaje_sobre_ingresados: Math.round((vivos / huevos) * 1000) / 10 })
      for (const k of ['fecha_eclosion', 'nacidos_vivos', 'nacidos_muertos', 'no_nacidos', 'hembras', 'machos']) marcas[k] = iso(marca(fEcl, 11))
    }
    capturas.push({ id: id(`r04|${clave}`), centroId: centro.id, codigo: 'R-04', fecha: f, areaId: inc.id, parvadaId: null, datos, marcas, capturadoEn: mCarga, creadoPor: persona(ctx, centro.id, ['campo', 'responsable_centro']), fotos: [] })
  }

  // R-08 · Inventario ------------------------------------------------------------------------
  // Consumo de alimento de las bitácoras (ya generadas) por centro, día y rutina.
  const bitacoras = await filas<{ centro_id: string; fecha: string; codigo: string; kg: number }>(
    ctx,
    `select c.centro_id::text as centro_id, to_char(c.fecha, 'YYYY-MM-DD') as fecha, p.codigo,
            coalesce(sum(public.numero_captura(c.datos -> 'alimento_kg')), 0)::float8 as kg
       from public.capturas c join public.plantillas_rutina p on p.id = c.plantilla_id and p.version = c.plantilla_version
      where p.codigo in ('R-01', 'R-02') and c.centro_id = any($1::uuid[])
      group by 1, 2, 3`,
    [idsCentros],
  )
  const ultimoLunes = (() => {
    let f = hoy
    while (diaSemana(f) !== 1) f = sumar(f, -1)
    return f
  })()
  const quienCuenta = (centro: typeof ver) => persona(ctx, centro.id, centro.codigo === 'CDMX' ? ['campo', 'logistica'] : ['campo', 'responsable_centro'])
  const alimentos = ctx.centros.flatMap((centro) => {
    if (centro === cdmx) return [{ centro, producto: 'Alimento crecimiento', rutinas: ['R-01', 'R-02'], diasObjetivo: 5 }]
    const crecimiento = { centro, producto: 'Alimento crecimiento', rutinas: ['R-02'], diasObjetivo: 22 }
    if (!centro.modulos.some((m) => m.tipo === 'reproductora')) return [crecimiento]
    return [crecimiento, { centro, producto: 'Alimento reproductora', rutinas: ['R-01'], diasObjetivo: 22 }]
  })
  for (const { centro, producto, rutinas, diasObjetivo } of alimentos) {
    const quien = quienCuenta(centro)
    const clave = `${centro.id}|${producto}`
    const desdeCuando = reciente(centro)
    // Lo que comen las aves de ese alimento, por día.
    const porDia = new Map<string, number>()
    for (const b of bitacoras) if (b.centro_id === centro.id && rutinas.some((r) => r === b.codigo)) porDia.set(b.fecha, (porDia.get(b.fecha) ?? 0) + b.kg)
    const servido = [...porDia].map(([fecha, kg]) => ({ fecha, kg }))
    const ultimos = servido.filter((b) => b.fecha > sumar(hoy, -7) && b.kg > 0)
    const diario = ultimos.length ? ultimos.reduce((s, b) => s + b.kg, 0) / ultimos.length : 100
    for (let lunes = ultimoLunes; lunes >= desdeCuando; lunes = sumar(lunes, -7)) {
      const consumidoDesde = servido.filter((b) => b.fecha > lunes).reduce((s, b) => s + b.kg, 0)
      // El último conteo deja los días objetivo a hoy; los anteriores, un nivel cómodo.
      const azar = az(`r08|${centro.codigo}|${producto}|${lunes}`)
      const kg = lunes === ultimoLunes ? Math.round(consumidoDesde + diasObjetivo * diario) : Math.round(diario * (14 + azar.entero(0, 6)))
      capturas.push({ id: id(`r08|conteo|${clave}|${lunes}`), centroId: centro.id, codigo: 'R-08', fecha: lunes, parvadaId: null, datos: { producto, tipo_movimiento: 'conteo', cantidad: kg, unidad: 'kg', cantidad_kg: kg }, capturadoEn: marca(lunes, 7, 10), creadoPor: quien, fotos: [] })
      // Entradas el miércoles de esa semana (si ya pasó y no es de la semana en curso).
      const miercoles = sumar(lunes, 2)
      if (lunes !== ultimoLunes && miercoles < hoy) {
        const bultos = azar.entero(20, 40)
        const ruta = foto(centro.id, miercoles, `r08|entrada|${clave}|${miercoles}`, quien, Date.parse(marca(miercoles, 12)))
        capturas.push({ id: id(`r08|entrada|${clave}|${miercoles}`), centroId: centro.id, codigo: 'R-08', fecha: miercoles, parvadaId: null, datos: { producto, tipo_movimiento: 'entrada', cantidad: bultos, unidad: 'bulto_25', cantidad_kg: bultos * 25, origen_destino: 'Proveedor de alimento (inventado)', comprobante: ruta }, capturadoEn: marca(miercoles, 12), creadoPor: quien, fotos: [ruta] })
      }
    }
  }
  // Lo demás de la bodega: un conteo del último lunes. Los ingredientes, solo donde se prepara alimento.
  const comunes = [['Cal hidratada', 'kg', 120], ['Etiquetas', 'piezas', 2000]] as const
  const ingredientes = [['Maíz', 'kg', 800], ['Pasta de soya', 'kg', 400], ['Salvado', 'kg', 200]] as const
  for (const centro of ctx.centros) {
    if (ultimoLunes < centro.inicio) continue
    const quien = quienCuenta(centro)
    for (const [prod, unidad, cant] of centro === ver ? [...comunes, ...ingredientes] : comunes) {
      capturas.push({ id: id(`r08|conteo|${centro.id}|${prod}|${ultimoLunes}`), centroId: centro.id, codigo: 'R-08', fecha: ultimoLunes, parvadaId: null, datos: { producto: prod, tipo_movimiento: 'conteo', cantidad: cant, unidad, ...(unidad === 'kg' ? { cantidad_kg: cant } : {}) }, capturadoEn: marca(ultimoLunes, 7, 20), creadoPor: quien, fotos: [] })
    }
  }
  // El conteo de dos semanas antes: con dos, Abasto ya sabe cuánto se usa.
  const antes = sumar(ultimoLunes, -14)
  if (antes >= ver.inicio) {
    for (const [prod, unidad, cant] of [['Etiquetas', 'piezas', 2700], ['Maíz', 'kg', 1500], ['Pasta de soya', 'kg', 750], ['Salvado', 'kg', 340]] as const) {
      capturas.push({ id: id(`r08|conteo-anterior|${ver.id}|${prod}|${antes}`), centroId: ver.id, codigo: 'R-08', fecha: antes, parvadaId: null, datos: { producto: prod, tipo_movimiento: 'conteo', cantidad: cant, unidad, ...(unidad === 'kg' ? { cantidad_kg: cant } : {}) }, capturadoEn: marca(antes, 7, 20), creadoPor: quienCuenta(ver), fotos: [] })
    }
  }

  // R-14 · Vehículos (CDMX) ------------------------------------------------------------------
  const logCdmx = persona(ctx, cdmx.id, ['logistica', 'responsable_centro'])
  const vehiculos = [
    { nombre: 'F150', placas: 'DEM-101-A', km: 48_200 },
    { nombre: 'F350', placas: 'DEM-202-B', km: 112_900 },
    { nombre: 'F550', placas: 'DEM-303-C', km: 87_300 },
  ]
  for (const v of vehiculos) {
    await ctx.db.query(
      `insert into public.vehiculos (id, centro_id, nombre, placas, creado_en, actualizado_en)
       values ($1::uuid, $2::uuid, $3, $4, now(), now()) on conflict do nothing`,
      [id(`vehiculo|${cdmx.id}|${v.nombre}`), cdmx.id, v.nombre, v.placas],
    )
  }
  const destinos = ['CEDIS', 'Planta de alimento', CLIENTES[1], CLIENTES[2], 'Veranda']
  // El kilometraje se acumula desde una fecha fija, así siempre sube aunque la base se ponga al día.
  for (let f = EPOCA_KM, i = 0; f <= hoy; f = sumar(f, 1), i += 1) {
    const v = vehiculos[i % vehiculos.length]
    if (!v) continue
    // Un viaje largo que nadie anotó: se nota en el siguiente de ese vehículo.
    if (i % 11 === 0) v.km += 1_800
    if (diaSemana(f) === 0) continue
    const azar = az(`r14|${f}`)
    const recorridos = azar.entero(35, 180)
    const inicial = v.km
    v.km += recorridos
    if (f < inicio) continue
    const abierta = f === hoy
    const ruta = foto(cdmx.id, f, `r14|${f}`, logCdmx, Date.parse(marca(f, 7)))
    capturas.push({
      id: id(`r14|${f}`),
      centroId: cdmx.id,
      codigo: 'R-14',
      fecha: f,
      parvadaId: null,
      datos: { vehiculo: v.nombre, chofer: 'Rocío Galván Medina', km_inicial: inicial, combustible: String(azar.entero(1, 4)), destino: azar.elegir(destinos), carga: azar.elegir(['Huevo en cajas', 'Alimento', 'Pollita', 'Vacío']), foto_odometro: ruta, ...(abierta ? {} : { km_final: v.km, km_recorridos: recorridos }) },
      capturadoEn: marca(f, 7, i % 50),
      creadoPor: logCdmx,
      fotos: [ruta],
    })
  }

  // R-15 · Entregas y R-16 · Acopio (CDMX) ---------------------------------------------------
  for (let f = inicio; f < hoy; f = sumar(f, 1)) {
    const d = diaSemana(f)
    const azar = az(`r15r16|${f}`)
    if (d === 2 || d === 5) {
      const ev = foto(cdmx.id, f, `r15|ev|${f}`, logCdmx, Date.parse(marca(f, 13)))
      const fi = foto(cdmx.id, f, `r15|fi|${f}`, logCdmx, Date.parse(marca(f, 13)))
      capturas.push({ id: id(`r15|${f}`), centroId: cdmx.id, codigo: 'R-15', fecha: f, parvadaId: null, datos: { destino_tipo: d === 2 ? 'cedis' : 'cliente', destino: d === 2 ? 'CEDIS' : azar.elegir(CLIENTES), productos: `${azar.entero(10, 60)} cajas de huevo`, recibio: azar.elegir(['Encargado de recepción', 'Responsable de tienda']), ...(azar.entero(1, 10) === 1 ? { incidencias: 'Dos cajas golpeadas' } : {}), foto_evidencia: ev, foto_firma: fi }, capturadoEn: marca(f, 13), creadoPor: logCdmx, fotos: [ev, fi] })
    }
    if (d === 3) {
      PRODUCTORES.forEach((productor, k) => {
        const total = azar.entero(9, 30) * 100
        // El último productor sube su merma en las semanas recientes (para el bloque 4).
        const pct = k === 3 ? 1.5 + (Math.round((msDeFecha(f) - msDeFecha(EPOCA_KM)) / 86_400_000) % 56) / 8 : azar.entero(10, 35) / 10
        const merma = Math.round((total * pct) / 100)
        const rota = Math.round(merma * 0.5)
        const picada = Math.round(merma * 0.3)
        const fragil = merma - rota - picada
        const buenas = total - merma
        const primera = Math.round(buenas * 0.8)
        const jumbo = Math.round(buenas * 0.1)
        capturas.push({ id: id(`r16|${f}|${k}`), centroId: cdmx.id, codigo: 'R-16', fecha: f, parvadaId: null, datos: { productor, fecha: f, huevo_primera: primera, huevo_jumbo: jumbo, huevo_segunda: buenas - primera - jumbo, merma_rota: rota, merma_picada: picada, merma_fragil: fragil, merma, total_piezas: total, porcentaje_merma: Math.round((merma / total) * 1000) / 10, porcentaje_primera: Math.round((primera / total) * 1000) / 10 }, capturadoEn: marca(f, 10, k * 10), creadoPor: logCdmx, fotos: [] })
      })
    }
  }

  // Inserción de capturas --------------------------------------------------------------------
  insertadas += await insertarCapturas(ctx, plantillas, capturas)
  // Abasto: uno ya pedido y otro con la cantidad cambiada. Fijos: lo que la persona cambie en la demostración se queda.
  await ctx.db.query(
    `insert into public.abasto_ajustes (centro_id, insumo_id, cantidad, nota, en_camino, en_camino_en)
     select $1::uuid, i.id, a.cantidad, a.nota, a.en_camino, a.en_camino_en
       from (values ('Maíz', null::numeric, 'Nota inventada: llega en dos viajes.', 500::numeric, $2::timestamptz), ('Salvado', 300, null, null, null)) as a (nombre, cantidad, nota, en_camino, en_camino_en)
       join public.insumos i on i.nombre = a.nombre
     on conflict do nothing`,
    [ver.id, marca(ultimoLunes, 9)],
  )
  await insertarFotos(ctx, fotos.filter((f) => !desde || new Date(f.ms).toISOString().slice(0, 10) >= desde))

  // Caja chica (solo finanzas) ---------------------------------------------------------------
  const caja: Record<string, unknown>[] = []
  const comprobantes: { ruta: string; dueno: string | null; ms: number }[] = []
  for (const centro of ctx.centros) {
    const quien = persona(ctx, centro.id, centro.codigo === 'CDMX' ? ['logistica', 'campo'] : ['campo', 'responsable_centro'])
    for (let f = reciente(centro); f < hoy; f = sumar(f, 1)) {
      const d = diaSemana(f)
      if (d !== 1 && d !== 4) continue
      if (desde && f < desde) continue
      const a = crearAzar(semillaDeTexto(`demo:caja:${centro.codigo}:${f}`))
      const ingreso = d === 1 && a.entero(1, 4) === 1
      const c = a.elegir(CONCEPTOS)
      const idMov = id(`caja|${centro.id}|${f}`)
      const ruta = `${centro.id}/finanzas/${idMov}.jpg`
      const m = marca(f, 15, a.entero(0, 59))
      caja.push({
        id: idMov, centro_id: centro.id, fecha: f, concepto: ingreso ? 'Reposición de caja chica' : c.concepto, categoria: ingreso ? 'reposicion' : c.categoria,
        tipo: ingreso ? 'ingreso' : 'gasto', monto: ingreso ? 1500 : a.entero(c.min, c.max), comprobante_ruta: ruta, responsable_id: quien,
        creado_en: m, creado_por: quien, actualizado_en: m, actualizado_por: quien,
      })
      comprobantes.push({ ruta, dueno: quien, ms: Date.parse(m) })
    }
  }
  await insertarFilas(ctx.db, 'finanzas.movimientos_caja', [
    ['id', 'uuid'], ['centro_id', 'uuid'], ['fecha', 'date'], ['concepto', 'text'], ['categoria', 'text'], ['tipo', 'text'], ['monto', 'numeric'],
    ['comprobante_ruta', 'text'], ['responsable_id', 'uuid'], ['creado_en', 'timestamptz'], ['creado_por', 'uuid'], ['actualizado_en', 'timestamptz'], ['actualizado_por', 'uuid'],
  ], caja, 'on conflict (id) do nothing')
  await insertarFotos(ctx, comprobantes)
  return insertadas + caja.length + (await agregarPendientes(ctx, ver.id, cdmx.id)) + (await agregarVisitas(ctx, ver.id))
}
