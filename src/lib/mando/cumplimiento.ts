import type { EstadoDiaMes } from '../../components/trenteraConteo'
import { diaDeLaSemana, sumarDiasFecha } from '../dominio/fechas'
import { generarTareasDelDia, idOtraBitacora, type PlantillaParaTareas, type TareaDelDia } from '../routines/tareas'
import { plantillasDelDia } from '../routines/versiones'
import type { Area, CentroResumen, ModuloCentro, Parvada, PlanSemanal, PlantillaRutinaFila } from '../supabase/tipos'

/**
 * Cumplimiento de rutinas por centro y día (RF-MAN-02), con el mismo motor que la pantalla Hoy:
 * las rutinas esperadas salen de las plantillas, módulos, áreas y parvadas del centro, y se
 * comparan con las tareas que ya están en el servidor (`tareas_rutina`).
 *
 * SUPUESTO: para días pasados se usan las áreas de hoy. Cada parvada cuenta solo entre su alta y su
 * cierre (`parvadaEspera`) y nunca antes de nacer. Una rutina omitida con motivo cuenta como hecha.
 *
 * Antes de que el centro arranque con la app no se espera nada (ver `cumplimientoDelPeriodo`).
 */

export interface CatalogoRed {
  centros: CentroResumen[]
  modulos: ModuloCentro[]
  areas: Area[]
  parvadas: Parvada[]
  planSemanal: PlanSemanal[]
  /** Todas las versiones: cada día se cuenta con la que se usaba. */
  plantillas: PlantillaRutinaFila[]
}

export interface TareaServidor {
  id: string
  centro_id: string
  fecha: string
  estado: string
}

export interface CumplimientoDia {
  fecha: string
  esperadas: number
  /** Las que ya están, también las que se capturaron después de su día. */
  hechas: number
  /** De las hechas, cuántas se capturaron después de su día. */
  tardias: number
  enBorrador: number
  faltantes: number
  estado: EstadoDiaMes
}

const HECHAS = new Set(['enviada', 'revisada', 'omitida'])

/** Plantillas de fase 1 que aplicaban al centro ese día, una por código (la versión más alta). */
function plantillasDe(plantillas: readonly PlantillaRutinaFila[], codigoCentro: string, fecha: string): PlantillaRutinaFila[] {
  const porCodigo = new Map<string, PlantillaRutinaFila>()
  for (const p of plantillasDelDia(plantillas, fecha)) {
    if (!Array.isArray(p.centros) || !p.centros.includes(codigoCentro)) continue
    if (typeof p.fase === 'number' && p.fase > 1) continue
    const previa = porCodigo.get(p.codigo)
    if (!previa || p.version > previa.version) porCodigo.set(p.codigo, p)
  }
  return [...porCodigo.values()]
}

/** Estado de un día a partir de lo esperado y lo hecho. Completo es todo hecho y a tiempo. */
export function estadoDelDia(esperadas: number, hechas: number, enBorrador: number, tardias = 0): EstadoDiaMes {
  if (esperadas === 0) return 'sin_dato'
  if (hechas - tardias >= esperadas) return 'completo'
  if (hechas > 0 || enBorrador > 0) return 'parcial'
  return 'faltante'
}

/** Las rutinas que tocaban en un centro ese día. */
export function tareasEsperadas(catalogo: CatalogoRed, centro: CentroResumen, fecha: string): TareaDelDia<PlantillaRutinaFila & PlantillaParaTareas>[] {
  return generarTareasDelDia({
    centro: { id: centro.id, codigo: centro.codigo },
    fecha,
    plantillas: plantillasDe(catalogo.plantillas, centro.codigo, fecha) as unknown as (PlantillaRutinaFila & PlantillaParaTareas)[],
    planSemanal: catalogo.planSemanal,
    areas: catalogo.areas,
    parvadas: catalogo.parvadas.filter((p) => !p.fecha_nacimiento || p.fecha_nacimiento.slice(0, 10) <= fecha),
    modulos: catalogo.modulos,
  })
}

/** El id que responde por una tarea: el suyo o, si lo que se hizo ese día fue la otra bitácora de la parvada, el de esa. */
export function idQueCuenta(centroId: string, tarea: Pick<TareaDelDia<PlantillaParaTareas>, 'id' | 'plantilla' | 'fecha' | 'parvadaId'>, hecha: (id: string) => boolean): string {
  if (hecha(tarea.id)) return tarea.id
  const otra = idOtraBitacora(centroId, tarea.plantilla.codigo, tarea.fecha, tarea.parvadaId)
  return otra !== null && hecha(otra) ? otra : tarea.id
}

/**
 * Cumplimiento de un centro en una fecha. `estados` es el estado de cada tarea del servidor por id;
 * `tardias`, los ids de las que se capturaron después de su día.
 */
export function cumplimientoDelDia(
  catalogo: CatalogoRed,
  centro: CentroResumen,
  fecha: string,
  estados: ReadonlyMap<string, string>,
  tardias: ReadonlySet<string> = new Set(),
): CumplimientoDia {
  const tareas = tareasEsperadas(catalogo, centro, fecha)
  let hechas = 0
  let despues = 0
  let enBorrador = 0
  for (const t of tareas) {
    const id = idQueCuenta(centro.id, t, (x) => HECHAS.has(estados.get(x) ?? ''))
    const estado = estados.get(id)
    if (estado && HECHAS.has(estado)) {
      hechas += 1
      if (tardias.has(id)) despues += 1
    } else if (estado === 'borrador') enBorrador += 1
  }
  return {
    fecha,
    esperadas: tareas.length,
    hechas,
    tardias: despues,
    enBorrador,
    faltantes: tareas.length - hechas,
    estado: estadoDelDia(tareas.length, hechas, enBorrador, despues),
  }
}

/**
 * Los últimos `dias` días (el último es `hoy`) de un centro, del más antiguo al más reciente.
 * Los días anteriores a `arranque` no esperan rutinas; con `arranque` nulo (el centro todavía no
 * empieza), ninguno.
 */
export function cumplimientoDelPeriodo(
  catalogo: CatalogoRed,
  centro: CentroResumen,
  hoy: string,
  tareas: readonly TareaServidor[],
  arranque: string | null,
  dias = 30,
  tardias?: ReadonlySet<string>,
): CumplimientoDia[] {
  const estados = new Map<string, string>()
  for (const t of tareas) if (t.centro_id === centro.id) estados.set(t.id, t.estado)
  const resultado: CumplimientoDia[] = []
  for (let i = dias - 1; i >= 0; i -= 1) {
    const fecha = sumarDiasFecha(hoy, -i)
    resultado.push(
      arranque !== null && fecha >= arranque
        ? cumplimientoDelDia(catalogo, centro, fecha, estados, tardias)
        : { fecha, esperadas: 0, hechas: 0, tardias: 0, enBorrador: 0, faltantes: 0, estado: 'sin_dato' },
    )
  }
  return resultado
}

/** Porcentaje de rutinas hechas a tiempo de un conjunto de días (nulo si no se esperaba ninguna). */
export function porcentajeCumplimiento(dias: readonly CumplimientoDia[]): number | null {
  const esperadas = dias.reduce((s, d) => s + d.esperadas, 0)
  if (esperadas === 0) return null
  return Math.round((100 * dias.reduce((s, d) => s + Math.min(d.hechas - d.tardias, d.esperadas), 0)) / esperadas)
}

/** Lunes de la semana de `fecha` (semana de lunes a domingo). */
export function lunesDeLaSemana(fecha: string): string {
  return sumarDiasFecha(fecha, -((diaDeLaSemana(fecha) + 6) % 7))
}
