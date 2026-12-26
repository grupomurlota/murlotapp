/**
 * Datos INVENTADOS del modo demostración (docs/TECNICO-PILOTO.md §10).
 *
 * `generarDatosDemo` corre en la base local (PGlite) como superusuario, después de las migraciones,
 * `seed.sql`, `seed/demo.sql` y la carga de las personas de demostración (`personas.ts`). Genera un
 * historial creíble para que la app se vea «usada»:
 *
 * - La red: los cinco centros. Veranda y CDMX desde el primer día del historial; Veracruz, Tetela y
 *   Colmena arrancan después (`datosRed.ts`).
 * - Bloque 1: las tareas de rutina de las últimas 12 semanas y de hoy, calculadas con el mismo motor
 *   que el celular (`generarTareasDelDia`, ids UUID v5 que la base comprueba con `public.id_tarea`).
 * - Bloque 2: la captura de cada tarea enviada o revisada, con sus fotos y un par de conflictos de
 *   sincronización (`datosCapturas.ts`).
 * - Bloque 3: la operación diaria (`datosOperacion.ts`) y la copia de los informes firmados
 *   (`datosInformes.ts`).
 *
 * Reglas (las mismas para los bloques que siguen):
 * - Todo es inventado. Nada de montos fuera del esquema `finanzas`; ninguna cifra de facturación,
 *   crédito ni utilidad.
 * - Reproducible: cada cosa usa su propio generador con semilla (`crearAzar(semillaDeTexto(...))`) y las
 *   filas se leen en un orden fijo. La semilla lleva el código del centro, nunca su id, que cambia de una
 *   base a otra. Misma fecha de hoy → mismos datos.
 * - Fechas relativas a `opciones.hoy` (la fecha de la Ciudad de México, `fechaHoyMexico()`).
 * - Se puede correr dos veces sin duplicar (`on conflict (id) do nothing`). La base local lo vuelve a
 *   correr cada día con la fecha nueva (`ponerDatosAlDia` de baseLocal.ts): solo agrega lo que falta.
 * - Si cambia este archivo (o azar.ts o el motor de tareas), los celulares reconstruyen su base: la
 *   huella la calcula vite.config.ts (ARCHIVOS_GENERADOR_DEMO). Si el generador empieza a usar otro
 *   módulo que cambie los datos, agrégalo a esa lista.
 *
 * Carga masiva: se apagan los disparadores con `session_replication_role = replica` (sin auditoría,
 * sin `fijar_columnas_comunes` ni validaciones de la base, y tampoco se revisan las llaves foráneas).
 * Por eso aquí se calculan los ids con el motor de la app y las marcas de tiempo a mano, y las
 * pruebas (tests/demo.pantallas.test.tsx) comprueban que coinciden con lo que exigiría la base.
 */
import { generarTareasDelDia, idTarea, type PlantillaParaTareas } from '../routines/tareas'
import type { CodigoCentro, Frecuencia, PorPlantilla } from '../routines/tipos'
import { crearAzar, semillaDeTexto, type Azar } from './azar'
import { generarCapturas } from './datosCapturas'
import { firmaDeLaSemana, generarCopiasDeInformes } from './datosInformes'
import { insertarFilas } from './datosInsertar'
import { agregarParvadasConHistoria, generarOperacion } from './datosOperacion'
import { arrancarCentrosNuevos, CENTROS_DEMO } from './datosRed'
import { cambiarRutinas, contestarPreguntasNuevas } from './datosRutinas'

/** Lo mínimo de PGlite (o de una transacción de PGlite) que se usa aquí. */
export interface BaseDemo {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>
  exec(sql: string): Promise<unknown>
}

export interface OpcionesDatosDemo {
  /** `AAAA-MM-DD`: fecha de hoy en la Ciudad de México. */
  hoy: string
  /**
   * `AAAA-MM-DD`: solo inserta lo de esta fecha en adelante. La base local lo usa al ponerse al día
   * (`ponerDatosAlDia`): agrega los días nuevos y completa el «hoy» anterior sin rellenar los huecos
   * del historial que ya existía. Cada generador calcula todo igual (mismos números al azar) y solo
   * filtra al insertar.
   */
  desde?: string
}

/** Días de historial antes de hoy. */
export const DIAS_HISTORIAL = 84

/** Zona de la Ciudad de México (sin horario de verano desde 2022). */
const ZONA_MX = '-06:00'

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/

/** Suma (o resta) días a una fecha `AAAA-MM-DD`, en UTC para que la zona del equipo no la mueva. */
export function sumarDias(fecha: string, dias: number): string {
  const m = RE_FECHA.exec(fecha)
  if (!m) throw new Error(`Fecha no válida (AAAA-MM-DD): «${fecha}».`)
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + dias))
  return d.toISOString().slice(0, 10)
}

function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
}

function diaDeLaSemana(fecha: string): number {
  return new Date(`${fecha}T12:00:00Z`).getUTCDay()
}

function marcaDeTiempo(fecha: string, hora: number, minuto: number): string {
  const hh = String(Math.min(Math.max(hora, 0), 23)).padStart(2, '0')
  const mm = String(Math.min(Math.max(minuto, 0), 59)).padStart(2, '0')
  return `${fecha}T${hh}:${mm}:00${ZONA_MX}`
}

/* ------------------------------------------------------------------------------------------
 * Contexto común: lo que ya está en la base y que usan todos los generadores
 * ---------------------------------------------------------------------------------------- */

interface PlantillaDemo extends PlantillaParaTareas {
  id: string
  version: number
  rolesCaptura: string[]
}

interface PersonaDeCentro {
  personaId: string
  rol: string
}

export interface CentroDemo {
  id: string
  codigo: CodigoCentro
  /** `AAAA-MM-DD` del primer día con datos: su arranque o, si no tiene, el del historial. */
  inicio: string
  /** Personas activas con rol en el centro (sin quien aún no entra por primera vez), por id. */
  personas: PersonaDeCentro[]
  /** Responsable del centro (o, si no hay, el MVZ de red): quien revisa u omite rutinas. */
  revisor: string | null
  modulos: { id: string; tipo: string; activo: boolean }[]
  areas: { id: string; modulo_id: string | null; activa: boolean; archivado_en: string | null }[]
  parvadas: {
    id: string
    area_id: string | null
    activa: boolean
    etapa: string
    archivado_en: string | null
    nacimiento: string
    fecha_alta: string | null
    cerrada_en: string | null
    origen_parvada_id: string | null
    creado_en: string
  }[]
  planSemanal: { dia_semana: number; actividad: string }[]
}

export interface ContextoDemo {
  db: BaseDemo
  hoy: string
  /** Solo se inserta lo de esta fecha en adelante (ver `OpcionesDatosDemo.desde`). */
  desde: string | null
  /** Los `DIAS_HISTORIAL` días antes de hoy, del más antiguo al de ayer. */
  diasPasados: string[]
  centros: CentroDemo[]
  plantillas: PlantillaDemo[]
  /** Ids de las rutinas esperadas por `centro_id|fecha`, sin contar el informe semanal. */
  esperadas: Map<string, string[]>
}

function textoOVacio(valor: unknown): string {
  return typeof valor === 'string' ? valor : ''
}

/** PGlite devuelve los arreglos de enum como texto `{a,b}` y los de texto como arreglo. */
function arregloDeTexto(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.map(String)
  if (typeof valor === 'string') {
    return valor
      .replace(/^\{|\}$/g, '')
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, ''))
      .filter(Boolean)
  }
  return []
}

async function filas<T>(db: BaseDemo, sql: string, params?: unknown[]): Promise<T[]> {
  const res = await db.query(sql, params)
  return res.rows as T[]
}

async function leerContexto(db: BaseDemo, hoy: string, desde: string | null): Promise<ContextoDemo> {
  const centrosBase = await filas<{ id: string; codigo: CodigoCentro; arranque: string | null }>(
    db,
    `select id::text as id, codigo, to_char(fecha_arranque, 'YYYY-MM-DD') as arranque from public.centros where codigo = any($1::text[]) order by codigo`,
    [CENTROS_DEMO as unknown as string[]],
  )

  // Quién trabaja en cada centro. Se omite a quien aún debe cambiar su contraseña temporal:
  // todavía no ha entrado a la app, así que no puede haber capturado nada.
  const personasCentro = await filas<{ persona_id: string; rol: string; centro_id: string }>(
    db,
    `select m.persona_id::text as persona_id, m.rol::text as rol, m.centro_id::text as centro_id
       from public.membresias m
       join public.personas p on p.id = m.persona_id
       left join auth.users u on u.id = p.id
      where p.activa
        and m.centro_id is not null
        and coalesce(u.raw_app_meta_data ->> 'must_change_password', 'false') <> 'true'
      order by m.persona_id, m.rol`,
  )
  const mvz = await filas<{ persona_id: string }>(
    db,
    `select m.persona_id::text as persona_id
       from public.membresias m join public.personas p on p.id = m.persona_id
      where p.activa and m.centro_id is null and m.rol = 'mvz'
      order by m.persona_id limit 1`,
  )

  const primerDia = sumarDias(hoy, -DIAS_HISTORIAL)
  const centros: CentroDemo[] = []
  for (const c of centrosBase) {
    const personas = personasCentro.filter((p) => p.centro_id === c.id).map((p) => ({ personaId: p.persona_id, rol: p.rol }))
    const responsable = personas.find((p) => p.rol === 'responsable_centro')?.personaId ?? null
    centros.push({
      id: c.id,
      codigo: c.codigo,
      inicio: c.arranque !== null && c.arranque > primerDia ? c.arranque : primerDia,
      personas,
      revisor: responsable ?? mvz[0]?.persona_id ?? null,
      modulos: await filas(
        db,
        `select id::text as id, tipo::text as tipo, activo from public.modulos_centro where centro_id = $1 order by tipo`,
        [c.id],
      ),
      areas: await filas(
        db,
        `select id::text as id, modulo_id::text as modulo_id, activa, archivado_en::text as archivado_en
           from public.areas where centro_id = $1 order by id`,
        [c.id],
      ),
      parvadas: await filas(
        db,
        `select id::text as id, area_id::text as area_id, activa, etapa::text as etapa,
                archivado_en::text as archivado_en, to_char(fecha_nacimiento, 'YYYY-MM-DD') as nacimiento,
                to_char(fecha_alta, 'YYYY-MM-DD') as fecha_alta, to_char(cerrada_en, 'YYYY-MM-DD') as cerrada_en,
                origen_parvada_id::text as origen_parvada_id,
                to_char(creado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as creado_en
           from public.parvadas where centro_id = $1 order by id`,
        [c.id],
      ),
      planSemanal: await filas(
        db,
        `select dia_semana, actividad from public.plan_semanal where centro_id = $1 order by dia_semana`,
        [c.id],
      ),
    })
  }

  const plantillasBase = await filas<{
    id: string
    codigo: string
    version: number
    vigente: boolean
    modulo: string
    centros: unknown
    frecuencia: Frecuencia
    por: PorPlantilla
    esperada_desde: string | null
    roles_captura: unknown
    fase: number
  }>(
    db,
    `select id::text as id, codigo, version, vigente, modulo, centros, frecuencia, por,
            to_char(esperada_desde, 'YYYY-MM-DD') as esperada_desde, roles_captura::text[] as roles_captura, fase
       from public.plantillas_rutina
      where vigente
      order by codigo, version desc`,
  )
  const plantillas: PlantillaDemo[] = []
  for (const p of plantillasBase) {
    // Igual que la pantalla Hoy: solo fase 1 y la versión más alta de cada código.
    if (p.fase > 1 || plantillas.some((q) => q.codigo === p.codigo)) continue
    plantillas.push({
      id: p.id,
      codigo: p.codigo,
      version: p.version,
      vigente: p.vigente,
      modulo: textoOVacio(p.modulo),
      centros: arregloDeTexto(p.centros) as CodigoCentro[],
      frecuencia: p.frecuencia,
      por: p.por,
      esperada_desde: p.esperada_desde,
      rolesCaptura: arregloDeTexto(p.roles_captura),
    })
  }

  const diasPasados = Array.from({ length: DIAS_HISTORIAL }, (_, i) => sumarDias(hoy, i - DIAS_HISTORIAL))
  return { db, hoy, desde, diasPasados, centros, plantillas, esperadas: new Map() }
}

/* ------------------------------------------------------------------------------------------
 * Bloque 1 · Tareas de rutina
 * ---------------------------------------------------------------------------------------- */

/** Motivos inventados para las rutinas omitidas (las omite el responsable o el MVZ). */
const MOTIVOS_OMISION = [
  'Lluvia fuerte: no se pudo entrar a los corrales.',
  'Se fue la luz en el centro toda la tarde.',
  'La parvada estaba en traslado ese día.',
  'El personal estaba en la capacitación de la red.',
  'Se hizo junto con la rutina del día siguiente.',
] as const

type EstadoDemo = 'enviada' | 'revisada' | 'omitida' | 'borrador' | 'faltante'

/** Qué parte de las rutinas nadie captura. Tetela empezó con más de la mitad y fue mejorando. */
function parteFaltante(centro: CentroDemo, fecha: string): number {
  const esDomingo = diaDeLaSemana(fecha) === 0
  if (centro.codigo === 'TET') return Math.max(0.03, 0.55 - (0.52 * diasEntre(centro.inicio, fecha)) / 49)
  if (centro.codigo === 'COL') return 0.15
  return esDomingo ? 0.18 : 0.08
}

/**
 * Estado verosímil de una tarea según qué tan atrás está su fecha.
 * SUPUESTO: una tarea «faltante» (que nadie capturó) no tiene fila en `tareas_rutina`, como en la
 * vida real: la fila nace cuando alguien captura. Lo mismo con las pendientes de hoy.
 */
function estadoDeTarea(azar: Azar, diasAtras: number, faltantes: number): EstadoDemo {
  const x = azar.siguiente()
  if (diasAtras === 0) {
    // Hoy: algunas ya enviadas, una que otra a medias, el resto pendiente.
    if (x < 0.4) return 'enviada'
    if (x < 0.48) return 'borrador'
    return 'faltante'
  }
  const omitidas = 0.03
  if (x < faltantes) return 'faltante'
  if (x < faltantes + omitidas) return 'omitida'
  // Lo de ayer y anteayer casi no se ha revisado todavía.
  const revisadas = diasAtras <= 2 ? 0.25 : 0.68
  return x < faltantes + omitidas + (1 - faltantes - omitidas) * revisadas ? 'revisada' : 'enviada'
}

/** Quién capturó: alguien del centro con un rol que captura esa rutina; de preferencia campo. */
function elegirCapturista(azar: Azar, centro: CentroDemo, plantilla: PlantillaDemo): string | null {
  const posibles = centro.personas.filter((p) => plantilla.rolesCaptura.includes(p.rol))
  if (posibles.length === 0) return null
  const deCampo = posibles.filter((p) => p.rol === 'campo')
  if (deCampo.length > 0 && azar.probabilidad(0.75)) return azar.elegir(deCampo).personaId
  return azar.elegir(posibles).personaId
}

/** Hora de captura: la sugerida de la plantilla (si trae HH:MM) o una hora de trabajo. */
function horaDeCaptura(azar: Azar, horaSugerida: string | undefined, esHoy: boolean): [number, number] {
  if (esHoy) return [azar.entero(7, 9), azar.entero(0, 59)]
  if (horaSugerida) {
    const [h, m] = horaSugerida.split(':').map(Number)
    const minutos = (h ?? 16) * 60 + (m ?? 0) + azar.entero(-10, 35)
    return [Math.floor(minutos / 60), minutos % 60]
  }
  return [azar.entero(8, 17), azar.entero(0, 59)]
}

const COLUMNAS_TAREA = [
  ['id', 'uuid'],
  ['centro_id', 'uuid'],
  ['plantilla_id', 'uuid'],
  ['plantilla_version', 'integer'],
  ['fecha', 'date'],
  ['area_id', 'uuid'],
  ['parvada_id', 'uuid'],
  ['estado', 'public.estado_tarea'],
  ['motivo_omision', 'text'],
  ['revisada_por', 'uuid'],
  ['revisada_en', 'timestamptz'],
  ['creado_en', 'timestamptz'],
  ['creado_por', 'uuid'],
  ['actualizado_en', 'timestamptz'],
  ['actualizado_por', 'uuid'],
] as const

type FilaTarea = Record<(typeof COLUMNAS_TAREA)[number][0], string | number | null>

/** Historial de tareas de rutina de cada centro, desde su primer día hasta hoy. */
async function generarTareasRutina(ctx: ContextoDemo): Promise<number> {
  const filasTarea: FilaTarea[] = []

  for (const centro of ctx.centros) {
    for (const fecha of [...ctx.diasPasados, ctx.hoy]) {
      if (fecha < centro.inicio) continue
      const diasAtras = diasEntre(fecha, ctx.hoy)
      const tareas = generarTareasDelDia({
        centro: { id: centro.id, codigo: centro.codigo },
        fecha,
        plantillas: ctx.plantillas,
        planSemanal: centro.planSemanal,
        areas: centro.areas,
        // Una parvada que aún no nacía ese día no tiene bitácora.
        parvadas: centro.parvadas.filter((p) => p.nacimiento <= fecha),
        modulos: centro.modulos,
      })
      ctx.esperadas.set(`${centro.id}|${fecha}`, tareas.filter((t) => t.plantilla.codigo !== 'R-21').map((t) => t.id))
      const esHoy = diasAtras === 0
      const azares = tareas.map((t) => crearAzar(semillaDeTexto(`demo:tarea:${centro.codigo}|${t.plantilla.codigo}|${fecha}|${t.parvadaId ?? t.areaId ?? ''}`)))
      const firmas = tareas.map((t) => (t.plantilla.codigo === 'R-21' ? firmaDeLaSemana(ctx, centro, fecha) : null))
      // Hoy, lo que tiene hora fija (cierre del centro, 16:15) todavía no se hace.
      const estados = tareas.map((t, i): EstadoDemo =>
        t.plantilla.codigo === 'R-21' ? (firmas[i] ? 'enviada' : 'faltante')
        : esHoy && t.horaSugerida ? 'faltante'
        : estadoDeTarea(azares[i]!, diasAtras, parteFaltante(centro, fecha)))
      // Y hoy siempre hay al menos una enviada, para que la trentera no se vea vacía.
      if (esHoy && !estados.includes('enviada')) {
        const primera = tareas.findIndex((t, i) => !t.horaSugerida && t.plantilla.codigo !== 'R-21' && estados[i] !== 'borrador')
        if (primera >= 0) estados[primera] = 'enviada'
      }

      for (const [i, tarea] of tareas.entries()) {
        const plantilla = tarea.plantilla
        const estado = estados[i] ?? 'faltante'
        if (estado === 'faltante') continue
        const azar = azares[i]!
        const capturista = elegirCapturista(azar, centro, plantilla)
        const [hora, minuto] = horaDeCaptura(azar, tarea.horaSugerida, esHoy)

        // Por si el motor cambiara: el id debe ser exactamente el que comprueba la base.
        const lugar = plantilla.por === 'parvada' ? tarea.parvadaId : plantilla.por === 'area' ? tarea.areaId : undefined
        if (tarea.id !== idTarea(centro.id, plantilla.codigo, fecha, lugar)) {
          throw new Error(`Id de tarea inesperado para ${plantilla.codigo} ${fecha}.`)
        }

        const creadoEn = firmas[i] ?? marcaDeTiempo(fecha, hora, minuto)
        const revisa = estado === 'revisada' || estado === 'omitida'
        const revisadaEn = revisa ? marcaDeTiempo(sumarDias(fecha, 1), azar.entero(7, 10), azar.entero(0, 59)) : null
        // Una omitida la registra el responsable (o el MVZ) sin captura de campo.
        const creadoPor = estado === 'omitida' ? centro.revisor : capturista
        filasTarea.push({
          id: tarea.id,
          centro_id: centro.id,
          plantilla_id: plantilla.id,
          plantilla_version: plantilla.version,
          fecha,
          area_id: tarea.areaId ?? null,
          parvada_id: tarea.parvadaId ?? null,
          estado,
          motivo_omision: estado === 'omitida' ? azar.elegir(MOTIVOS_OMISION) : null,
          revisada_por: revisa ? centro.revisor : null,
          revisada_en: revisadaEn,
          creado_en: creadoEn,
          creado_por: creadoPor,
          actualizado_en: revisadaEn ?? creadoEn,
          actualizado_por: revisa ? centro.revisor : creadoPor,
        })
      }
    }
  }

  const nuevas = ctx.desde ? filasTarea.filter((f) => String(f.fecha) >= (ctx.desde ?? '')) : filasTarea
  await insertarFilas(ctx.db, 'public.tareas_rutina', COLUMNAS_TAREA, nuevas, 'on conflict (id) do nothing')
  return nuevas.length
}

/* ------------------------------------------------------------------------------------------
 * Entrada
 * ---------------------------------------------------------------------------------------- */

/**
 * Genera los datos inventados de demostración. Corre como superusuario en la base local, después
 * de migraciones, `seed.sql`, `seed/demo.sql` y personas de demostración.
 */
export async function generarDatosDemo(db: BaseDemo, opciones: OpcionesDatosDemo): Promise<void> {
  if (!RE_FECHA.test(opciones.hoy)) throw new Error(`Fecha de hoy no válida (AAAA-MM-DD): «${opciones.hoy}».`)
  if (opciones.desde !== undefined && !RE_FECHA.test(opciones.desde)) {
    throw new Error(`Fecha «desde» no válida (AAAA-MM-DD): «${opciones.desde}».`)
  }

  // Carga masiva sin disparadores (auditoría, columnas comunes, validaciones). Ver el encabezado.
  await db.exec('set session_replication_role = replica')
  try {
    // Las parvadas inventadas de `seed/demo.sql` llevan en la app toda su vida: sin esto su alta sería
    // hoy y el historial que se genera abajo no contaría en el cumplimiento.
    await db.exec(`update public.parvadas set fecha_alta = fecha_nacimiento where id::text like 'de000000-0000-4000-8000-0000000003%'`)
    await arrancarCentrosNuevos(db, opciones.hoy)
    // Igual con la apertura del centro: aquí se espera desde el primer día del historial. Al ponerse al día no se recorre.
    await db.query(`update public.plantillas_rutina set esperada_desde = least(esperada_desde, $1::date) where codigo = 'R-26'`, [
      sumarDias(opciones.hoy, -DIAS_HISTORIAL),
    ])
    // Una rutina que ya se cambió en la app hace 20 días y otra con un borrador.
    await cambiarRutinas(db, sumarDias(opciones.hoy, -20))
    // La parvada separada y la cerrada van primero: así sus días tienen rutinas y bitácoras.
    await agregarParvadasConHistoria(await leerContexto(db, opciones.hoy, opciones.desde ?? null))
    const ctx = await leerContexto(db, opciones.hoy, opciones.desde ?? null)

    // Bloque 1 · Centros y rutinas.
    await generarTareasRutina(ctx)

    // Bloque 2 · Captura sin señal: valores de las tareas enviadas o revisadas de arriba.
    await generarCapturas(ctx)

    // Bloque 3 · Operación diaria: rutinas por evento, vehículos y caja chica (solo en finanzas).
    await generarOperacion(ctx)

    await contestarPreguntasNuevas(db)

    // Al final: la copia de cada informe firmado dice lo que ya está capturado.
    await generarCopiasDeInformes(ctx)

    // Un bloque nuevo: una función que recibe `ctx`, usa SU PROPIA semilla, respeta `ctx.desde` y se
    // llama aquí en orden. Si necesita sus disparadores, que haga `set session_replication_role = origin`
    // antes de insertar y lo regrese a `replica`.
  } finally {
    await db.exec('set session_replication_role = origin')
  }
}
