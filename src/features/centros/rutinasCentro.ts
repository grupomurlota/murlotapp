/**
 * Rutinas de un centro a partir del catálogo guardado en el celular (lógica pura, sin React ni red).
 *
 * - `rutinasDeHoy`: lo que toca hoy (trentera y lista de la pantalla Hoy). Las tareas las calcula el
 *   motor de plantillas (`generarTareasDelDia`, mismo UUID v5 que el servidor); el estado sale de la
 *   caché de `tareas_rutina` o es «pendiente» si la tarea aún no existe en el servidor.
 * - `rutinasPorEvento`: lo que se captura cuando pasa algo (pantalla Capturar), agrupado por módulo.
 * - `rutinasSiempreALaMano`: las programadas que además están todos los días en Capturar (limpieza).
 *
 * SUPUESTO: las plantillas salen solo de la caché de `plantillas_rutina` (la base manda). No se usa
 * `PLANTILLAS_FASE_1` como respaldo: sin un id real de la base, la tarea no se podría enviar después.
 */
import type { CatalogoCentro } from '../../lib/offline/cache'
import { etiquetaModulo, modulosDePlantilla } from '../../lib/routines/catalogo'
import { fechaHoyMexico, generarTareasDelDia } from '../../lib/routines/tareas'
import type { CodigoCentro } from '../../lib/routines/tipos'
import { plantillasDelDia } from '../../lib/routines/versiones'
import type { CentroResumen, EstadoTareaRutina, PlantillaRutinaFila, TareaRutina } from '../../lib/supabase/tipos'

export type PlantillaVista = PlantillaRutinaFila

/** La fila de la base guarda `centros` como texto; el motor los tipa como códigos de centro. */
type PlantillaMotor = PlantillaRutinaFila & { centros: CodigoCentro[] }

export interface RutinaDeHoy {
  /** UUID v5 de la tarea (igual en el celular y en el servidor). */
  id: string
  codigo: string
  nombre: string
  /** Área o parvada en palabras; nulo si la rutina es de todo el centro. */
  lugar: string | null
  /** `HH:MM` si la plantilla trae hora; si no, el momento en palabras («Cierre del día»). */
  horaSugerida: string | null
  estado: EstadoTareaRutina
  plantilla: PlantillaVista
  areaId: string | null
  parvadaId: string | null
}

export interface GrupoPorEvento {
  /** Nombre del módulo en palabras ("Logística"). */
  modulo: string
  /** Clave sin espacios ni acentos, para ids de HTML. */
  clave: string
  plantillas: PlantillaVista[]
}

function clave(texto: string): string {
  return (
    texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'general'
  )
}

/** Nombre del módulo en palabras; «General» si la plantilla no trae módulo. */
export function nombreModulo(modulo: string | null | undefined): string {
  return etiquetaModulo(modulo ?? '') || 'General'
}

/**
 * Plantillas que aplican ese día (por omisión, hoy) a un centro (por su código: 'VER', 'CDMX', ...), una por
 * código (la versión más alta) y ordenadas por código.
 */
export function plantillasDelCentro(catalogo: CatalogoCentro, centro: CentroResumen, fecha: string = fechaHoyMexico()): PlantillaVista[] {
  const porCodigo = new Map<string, PlantillaVista>()
  for (const p of plantillasDelDia([...catalogo.plantillas, ...catalogo.plantillasAnteriores], fecha)) {
    if (!Array.isArray(p.centros) || !p.centros.includes(centro.codigo)) continue
    // SUPUESTO: el piloto solo usa las rutinas de fase 1 (el importador ya solo carga esas).
    if (typeof p.fase === 'number' && p.fase > 1) continue
    const previa = porCodigo.get(p.codigo)
    if (!previa || p.version > previa.version) porCodigo.set(p.codigo, p)
  }
  return [...porCodigo.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es-MX', { numeric: true }))
}

/** ¿El centro tiene activo alguno de los módulos que pide la plantilla? (Las generales aplican siempre.) */
function moduloActivo(catalogo: CatalogoCentro, plantilla: PlantillaVista): boolean {
  const requeridos = modulosDePlantilla({ modulo: plantilla.modulo ?? '' })
  if (requeridos.length === 0) return true
  const activos = new Set<string>(catalogo.modulos.filter((m) => m.activo).map((m) => m.tipo))
  return requeridos.some((m) => activos.has(m))
}

/**
 * ¿Alguno de estos roles captura la plantilla? Mismo criterio que la base de datos
 * (`public.puedo_capturar_rutina`: el rol debe estar en `roles_captura`). Sin roles (`undefined`)
 * no se filtra. La pantalla solo decide qué mostrar: la base vuelve a revisarlo al guardar.
 */
export function puedeCapturar(plantilla: Pick<PlantillaVista, 'roles_captura'>, roles?: readonly string[]): boolean {
  if (!roles) return true
  const rolesCaptura = Array.isArray(plantilla.roles_captura) ? plantilla.roles_captura : []
  return rolesCaptura.some((r) => roles.includes(r))
}

/**
 * Rutinas de hoy del centro, en el orden de la lista (por código y luego por área o parvada).
 * Si se pasan los roles de la persona, solo quedan las que su rol captura: la trentera y
 * «Te faltan N» cuentan solo lo que le toca a ella.
 */
export function rutinasDeHoy(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  fecha: string,
  roles?: readonly string[],
): RutinaDeHoy[] {
  const tareas = generarTareasDelDia({
    centro: { id: centro.id, codigo: centro.codigo },
    fecha,
    plantillas: plantillasDelCentro(catalogo, centro, fecha).filter((p) => puedeCapturar(p, roles)) as PlantillaMotor[],
    planSemanal: catalogo.planSemanal,
    areas: catalogo.areas,
    parvadas: catalogo.parvadas,
    modulos: catalogo.modulos,
  })

  const areas = new Map(catalogo.areas.map((a) => [a.id, a]))
  const parvadas = new Map(catalogo.parvadas.map((p) => [p.id, p]))
  const guardadas = new Map<string, TareaRutina>(
    catalogo.tareas.filter((t) => t.centro_id === centro.id && t.fecha.slice(0, 10) === fecha).map((t) => [t.id, t]),
  )

  return tareas.map((t) => {
    const parvada = t.parvadaId ? parvadas.get(t.parvadaId) : undefined
    const area = t.areaId ? areas.get(t.areaId) : parvada?.area_id ? areas.get(parvada.area_id) : undefined
    const lugar = parvada ? [parvada.codigo, area?.nombre].filter(Boolean).join(', ') : (area?.nombre ?? null)
    return {
      id: t.id,
      codigo: t.plantilla.codigo,
      nombre: t.plantilla.nombre,
      lugar,
      // SUPUESTO: si la plantilla no trae hora (HH:MM), se muestra el momento en palabras.
      horaSugerida: t.horaSugerida ?? t.plantilla.frecuencia?.momento ?? null,
      estado: guardadas.get(t.id)?.estado ?? 'pendiente',
      plantilla: t.plantilla,
      areaId: t.areaId ?? null,
      parvadaId: t.parvadaId ?? null,
    }
  })
}

export function buscarRutinaDeHoy(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  fecha: string,
  tareaId: string,
  roles?: readonly string[],
): RutinaDeHoy | null {
  return rutinasDeHoy(catalogo, centro, fecha, roles).find((r) => r.id === tareaId) ?? null
}

/**
 * Rutinas por evento del centro agrupadas por módulo (pantalla Capturar). Solo las de módulos
 * activos en el centro. Si se pasan los roles de la persona, solo quedan las que su rol captura
 * (`roles_captura`). La base de datos lo vuelve a revisar al guardar la tarea
 * (`public.puedo_capturar_rutina` en las políticas de `tareas_rutina`): la pantalla nunca es la
 * única barrera.
 */
export function rutinasPorEvento(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  roles?: readonly string[],
): GrupoPorEvento[] {
  const grupos = new Map<string, GrupoPorEvento>()
  for (const p of plantillasDelCentro(catalogo, centro)) {
    if (p.frecuencia?.tipo !== 'por_evento' || !moduloActivo(catalogo, p)) continue
    if (!puedeCapturar(p, roles)) continue
    const modulo = nombreModulo(p.modulo)
    const k = clave(modulo)
    const grupo = grupos.get(k) ?? { modulo, clave: k, plantillas: [] }
    grupo.plantillas.push(p)
    grupos.set(k, grupo)
  }
  return [...grupos.values()]
}

/**
 * Rutinas programadas que también están siempre en Capturar, toque o no toque hoy.
 * SUPUESTO: solo la limpieza; se limpia cualquier día, no nada más los del plan.
 */
const CODIGOS_SIEMPRE = ['R-10']

/** La tarea de esa rutina en la que la persona elige el área. Las que ya la fijan se abren desde Hoy. */
export function tareaDondeSeElige(deHoy: readonly RutinaDeHoy[], codigo: string): RutinaDeHoy | null {
  return deHoy.find((r) => r.codigo === codigo && !r.areaId && !r.parvadaId) ?? null
}

/**
 * Las de `CODIGOS_SIEMPRE` que la persona captura y a dónde llevan. Si hoy toca, a su tarea (o a otra área
 * de esa tarea si ya hay una capturada); si no, a una captura sin tarea, que se guarda pero no cuenta en
 * el cumplimiento.
 */
export function rutinasSiempreALaMano(
  catalogo: CatalogoCentro,
  centro: CentroResumen,
  fecha: string,
  roles?: readonly string[],
  /** Tareas con algo ya capturado en este celular (enviado, por enviar o con error): el servidor aún no lo sabe. */
  capturadas: ReadonlySet<string> = new Set(),
): { plantilla: PlantillaVista; a: string }[] {
  const deHoy = rutinasDeHoy(catalogo, centro, fecha, roles)
  return plantillasDelCentro(catalogo, centro, fecha)
    .filter((p) => CODIGOS_SIEMPRE.includes(p.codigo) && p.frecuencia?.tipo !== 'por_evento' && moduloActivo(catalogo, p) && puedeCapturar(p, roles))
    .map((plantilla) => {
      const tarea = tareaDondeSeElige(deHoy, plantilla.codigo)
      if (!tarea) return { plantilla, a: `/centros/capturar/nueva/${encodeURIComponent(plantilla.codigo)}` }
      const yaHay = tarea.estado === 'enviada' || tarea.estado === 'revisada' || capturadas.has(tarea.id)
      return { plantilla, a: `/centros/capturar/${tarea.id}${yaHay ? '?otra=1' : ''}` }
    })
}

/**
 * ¿La rutina de movimientos guardada en el celular ya tiene conteo y cierre? Antes de esa versión tampoco se puede
 * anular: la base no lo entendería.
 */
export function puedeContarYCerrar(catalogo: CatalogoCentro, centro: CentroResumen): boolean {
  return (buscarPlantilla(catalogo, centro, 'R-07')?.version ?? 0) >= 2
}

/** ¿El celular ya tiene la rutina para aplazar o aclarar una vacuna? Sin ella no se ofrece: la liga no abriría nada. */
export function puedeAclararVacunas(catalogo: CatalogoCentro, centro: CentroResumen): boolean {
  return buscarPlantilla(catalogo, centro, 'R-27') !== null
}

/** La plantilla del centro por su código (R-14), la que se usa ese día. */
export function buscarPlantilla(catalogo: CatalogoCentro, centro: CentroResumen, codigo: string, fecha?: string): PlantillaVista | null {
  return plantillasDelCentro(catalogo, centro, fecha).find((p) => p.codigo === codigo) ?? null
}
