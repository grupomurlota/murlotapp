// @vitest-environment node
/**
 * Un centro cuenta rutinas faltantes solo desde que arranca con la app (RF-MAN-02, RF-MAN-04):
 * desde su fecha de arranque o, si no la tiene, desde su primera rutina capturada.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { semaforoCentro } from '../src/features/mando/semaforo'
import { alertasFaltaCaptura, cargarDatosMando, type DatosMando, type Umbral } from '../src/features/mando/useDatosMando'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { cumplimientoDelDia, porcentajeCumplimiento, type CatalogoRed } from '../src/lib/mando/cumplimiento'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { idTarea } from '../src/lib/routines/tareas'

const HOY = '2026-12-18'
let base: BaseDemo
let cliente: SupabaseClient

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
  cliente = await entrarComo('direccion')
})

async function entrarComo(rol: string): Promise<SupabaseClient> {
  const demo = crearClienteDemo({ obtenerBase: async () => base })
  const persona = PERSONAS_DEMO.find((p) => p.roles.some((r) => r.rol === rol))
  if (!persona) throw new Error(`Falta alguien con el rol ${rol}`)
  const { error } = await demo.auth.signInWithPassword({ email: persona.email, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  return demo as unknown as SupabaseClient
}

afterAll(async () => {
  await base?.cerrar()
})

const arrancar = (codigo: string, fecha: string | null) =>
  base.db.query('update public.centros set fecha_arranque = $2::date where codigo = $1', [codigo, fecha])

function centro(datos: DatosMando, codigo: string) {
  const r = datos.centros.find((c) => c.centro.codigo === codigo)
  if (!r) throw new Error(`Falta ${codigo}`)
  return r
}
const faltas = (datos: DatosMando, codigo: string) =>
  datos.alertas.filter((a) => a.indicador === 'falta_captura' && a.centro_id === centro(datos, codigo).centro.id)

type Fila = Record<string, unknown>

/** El mismo cliente, pero las filas de algunas tablas llegan cambiadas: como si la base ya trajera algo nuevo. */
function conFilas(original: SupabaseClient, cambios: Record<string, (filas: Fila[]) => Fila[]>): SupabaseClient {
  const envolver = (consulta: object, cambiar: (filas: Fila[]) => Fila[]): object =>
    new Proxy(consulta, {
      get(objeto, nombre) {
        const valor = Reflect.get(objeto, nombre) as unknown
        if (typeof valor !== 'function') return valor
        if (nombre !== 'then') return (...args: unknown[]) => envolver(valor.apply(objeto, args) as object, cambiar)
        return (bien: (r: unknown) => unknown, mal?: (e: unknown) => unknown) =>
          (objeto as PromiseLike<{ data: Fila[] | null }>).then((r) => ({ ...r, data: r.data && cambiar(r.data) })).then(bien, mal)
      },
    })
  return {
    rpc: (...args: Parameters<SupabaseClient['rpc']>) => original.rpc(...args),
    from: (tabla: string) => (cambios[tabla] ? envolver(original.from(tabla), cambios[tabla]) : original.from(tabla)),
  } as unknown as SupabaseClient
}

describe('lo que la base agregue después', () => {
  afterEach(() => arrancar('VER', null))

  it('una rutina nueva no suma esperadas ni abre faltantes antes de su primer día', async () => {
    await arrancar('VER', '2026-12-14')
    const soloCierre = (esperada_desde: string | null) =>
      cargarDatosMando(
        conFilas(cliente, {
          plantillas_rutina: (filas) => filas.filter((p) => p.codigo === 'R-19').map((p) => ({ ...p, esperada_desde })),
          tareas_rutina: () => [],
        }),
        HOY,
      )
    const esperadas = (datos: DatosMando) => centro(datos, 'VER').dias.filter((d) => d.esperadas > 0).map((d) => d.fecha)

    const nueva = await soloCierre('2026-12-16')
    expect(esperadas(nueva)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18'])
    expect(faltas(nueva, 'VER').map((a) => a.fecha).sort()).toEqual(['2026-12-16', '2026-12-17'])

    const deSiempre = await soloCierre(null)
    expect(esperadas(deSiempre)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
    expect(faltas(deSiempre, 'VER')).toHaveLength(4)
  })

  it('una alerta o un límite de un indicador que esta versión no conoce no llega a las pantallas', async () => {
    const normales = await cargarDatosMando(cliente, HOY)
    expect(normales.alertas.length).toBeGreaterThan(0)
    const conNuevo = (filas: Fila[]) => [...filas, { ...filas[0], id: 'nuevo', clave: 'algo_nuevo:x', indicador: 'algo_nuevo', severidad: 'critica', estado: 'abierta' }]
    const datos = await cargarDatosMando(conFilas(cliente, { v_alertas: conNuevo, umbrales_alerta: conNuevo }), HOY)
    expect(datos.alertas.map((a) => a.clave)).toEqual(normales.alertas.map((a) => a.clave))
    expect(datos.centros.map((c) => c.alertasAbiertas.length)).toEqual(normales.centros.map((c) => c.alertasAbiertas.length))
    expect(datos.umbrales).toHaveLength(normales.umbrales.length)
  })
})

describe('límite apagado en un centro', () => {
  const limite = (centro_id: string | null, severidad: Umbral['severidad'], valor: number, cambios: Partial<Umbral> = {}): Umbral => ({
    id: `${centro_id}-${severidad}`, indicador: 'falta_captura', etapa: null, centro_id, severidad, valor, por_definir: true, activo: true, notas: null, ...cambios,
  })
  const dias = [{ fecha: '2026-12-17', esperadas: 6, hechas: 1, tardias: 0, enBorrador: 0, faltantes: 5, estado: 'parcial' as const }]
  const severidades = (id: string, umbrales: Umbral[]) =>
    alertasFaltaCaptura({ id, codigo: id, nombre: id, activo: true }, dias, HOY, umbrales, new Map()).map((a) => a.severidad)
  const red = [limite(null, 'aviso', 1), limite(null, 'critica', 4)]

  it('no abre alertas ahí ni baja al límite de la red; en los demás, sí', () => {
    const apagados = [...red, limite('c1', 'aviso', 1, { apagado: true }), limite('c1', 'critica', 4, { apagado: true })]
    expect(severidades('c1', apagados)).toEqual([])
    expect(severidades('c2', apagados)).toEqual(['critica'])
  })

  it('se apaga por severidad, y un renglón inactivo regresa al de la red', () => {
    expect(severidades('c1', [...red, limite('c1', 'critica', 4, { apagado: true })])).toEqual(['aviso'])
    expect(severidades('c1', [...red, limite('c1', 'critica', 4, { apagado: true, activo: false })])).toEqual(['critica'])
  })
})

describe('lo capturado después de su día', () => {
  const AYER = '2026-12-17'
  afterEach(() => arrancar('VER', null))

  /** Veranda arrancó ayer con cuatro rutinas y todas están enviadas. `v_tareas_tardias` contesta lo que se pida. */
  async function conTardias(respuesta: (ids: string[]) => { data: Fila[] | null; error: unknown }) {
    await arrancar('VER', AYER)
    const ver = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'VER'`)).rows[0]!.id
    const areas = ['a1', 'a2', 'a3', 'a4']
    const ids = areas.map((a) => idTarea(ver, 'R-19', AYER, a))
    const conDatos = conFilas(cliente, {
      plantillas_rutina: (filas) => filas.filter((p) => p.codigo === 'R-19').map((p) => ({ ...p, por: 'area', modulo: 'centro' })),
      areas: (filas) => areas.map((id) => ({ ...filas[0], id, centro_id: ver, modulo_id: null, activa: true })),
      tareas_rutina: () => ids.map((id) => ({ id, centro_id: ver, fecha: AYER, estado: 'enviada' })),
    })
    const vista = { select: () => vista, gte: () => vista, order: () => vista, range: async () => respuesta(ids) }
    const conVista = { rpc: conDatos.rpc, from: (tabla: string) => (tabla === 'v_tareas_tardias' ? vista : conDatos.from(tabla)) } as unknown as SupabaseClient
    return cargarDatosMando(conVista, HOY)
  }

  it('cuenta como hecho pero no a tiempo, y no abre alerta', async () => {
    const datos = await conTardias((ids) => ({ data: [{ tarea_id: ids[0] }], error: null }))
    const ver = centro(datos, 'VER')
    const dia = ver.dias.find((d) => d.fecha === AYER)!
    expect(dia).toEqual({ fecha: AYER, esperadas: 4, hechas: 4, tardias: 1, enBorrador: 0, faltantes: 0, estado: 'parcial' })
    expect(porcentajeCumplimiento([dia])).toBe(75)
    expect(ver).toMatchObject({ porcentajeSemana: 75, tardiasSemana: 1 })
    expect(faltas(datos, 'VER')).toEqual([])
  })

  it('si la base todavía no lo distingue, todo cuenta a tiempo; otro error sí se dice', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      const ver = centro(await conTardias(() => ({ data: null, error: { code } })), 'VER')
      expect(ver.dias.find((d) => d.fecha === AYER)).toMatchObject({ hechas: 4, tardias: 0, estado: 'completo' })
      expect(ver).toMatchObject({ porcentajeSemana: 100, tardiasSemana: 0 })
    }
    await expect(conTardias(() => ({ data: null, error: { code: '42501' } }))).rejects.toMatchObject({ code: '42501' })
  })
})

describe('una parvada que cambió de módulo', () => {
  it('sus días anteriores cuentan con la bitácora que sí se hizo, y a tiempo o después según esa', async () => {
    const { rows } = await base.db.query<CatalogoRed['plantillas'][number]>(`select * from public.plantillas_rutina where vigente and codigo in ('R-01', 'R-02')`)
    const ver = centro(await cargarDatosMando(cliente, HOY), 'VER').centro
    const catalogo = {
      centros: [ver], planSemanal: [], plantillas: rows,
      modulos: [{ id: 'm1', centro_id: ver.id, tipo: 'reproductora', activo: true }],
      areas: [{ id: 'a1', centro_id: ver.id, modulo_id: 'm1', nombre: 'Caseta Ejemplo', tipo_area: 'caseta', capacidad: 200, activa: true }],
      parvadas: [{ id: 'p1', centro_id: ver.id, area_id: 'a1', codigo: 'REP-DEMO-01', activa: true, etapa: 'reproductora' }],
    } as unknown as CatalogoRed
    const dia = '2026-12-15'
    const anterior = idTarea(ver.id, 'R-02', dia, 'p1')
    const cuenta = (estado: string, tardias: string[] = []) => cumplimientoDelDia(catalogo, ver, dia, new Map([[anterior, estado]]), new Set(tardias))
    expect(cuenta('enviada')).toMatchObject({ esperadas: 1, hechas: 1, tardias: 0, faltantes: 0, estado: 'completo' })
    expect(cuenta('enviada', [anterior])).toMatchObject({ hechas: 1, tardias: 1, faltantes: 0 })
    expect(cuenta('pendiente')).toMatchObject({ esperadas: 1, hechas: 0, faltantes: 1 })
  })
})

describe('arranque de un centro', () => {
  it('con fecha de arranque, los días anteriores no esperan rutinas ni abren alertas', async () => {
    await arrancar('CDMX', '2026-12-16')
    const datos = await cargarDatosMando(cliente, HOY)
    const cdmx = centro(datos, 'CDMX')
    const antes = cdmx.dias.filter((d) => d.fecha < '2026-12-16')
    expect(antes).toHaveLength(27)
    expect(antes.every((d) => d.esperadas === 0 && d.faltantes === 0 && d.estado === 'sin_dato')).toBe(true)
    expect(cdmx.dias.filter((d) => d.fecha >= '2026-12-16').every((d) => d.esperadas > 0)).toBe(true)
    expect(faltas(datos, 'CDMX').every((a) => a.fecha >= '2026-12-16')).toBe(true)
    // Solo cambia ese centro.
    expect(centro(datos, 'VER').dias.some((d) => d.fecha < '2026-12-16' && d.esperadas > 0)).toBe(true)
  })

  it('quien no puede ver rutinas no recibe faltantes, alertas ni un «por arrancar» falso', async () => {
    const administracion = await entrarComo('administracion')
    for (const fecha of [null, '2026-12-15']) {
      await arrancar('CDMX', fecha)
      const datos = await cargarDatosMando(administracion, HOY)
      const cdmx = centro(datos, 'CDMX')
      expect(cdmx.veRutinas).toBe(false)
      expect(cdmx.dias.every((d) => d.esperadas === 0)).toBe(true)
      expect(faltas(datos, 'CDMX')).toEqual([])
      expect(semaforoCentro({ ...cdmx, alertasAbiertas: [] }).texto).toBe('Sin acceso a rutinas')
    }
    expect(centro(await cargarDatosMando(cliente, HOY), 'CDMX').veRutinas).toBe(true)
  })

  it('la semana se cuenta hasta ayer, y en lunes es la semana pasada', async () => {
    await arrancar('CDMX', '2026-12-01')
    const suma = (datos: DatosMando, desde: string, hasta: string) => {
      const dias = centro(datos, 'CDMX').dias.filter((d) => d.fecha >= desde && d.fecha <= hasta)
      return Math.round((100 * dias.reduce((s, d) => s + d.hechas - d.tardias, 0)) / dias.reduce((s, d) => s + d.esperadas, 0))
    }
    const viernes = await cargarDatosMando(cliente, HOY)
    expect(viernes.semanaPasada).toBe(false)
    expect(centro(viernes, 'CDMX').porcentajeSemana).toBe(suma(viernes, '2026-12-14', '2026-12-17'))
    const lunes = await cargarDatosMando(cliente, '2026-12-14')
    expect(lunes.semanaPasada).toBe(true)
    expect(centro(lunes, 'CDMX').porcentajeSemana).toBe(suma(lunes, '2026-12-07', '2026-12-13'))
  })

  it('nombra los centros que todavía no usan la app, sin contarlos en la red', async () => {
    // Colmena, como si nunca hubiera empezado.
    await base.db.exec(`begin; set local session_replication_role = replica;
      delete from public.tareas_rutina where centro_id = (select id from public.centros where codigo = 'COL');
      update public.centros set activo = false, fecha_arranque = null where codigo = 'COL'; commit;`)
    const datos = await cargarDatosMando(cliente, HOY)
    expect(datos.centros.map((c) => c.centro.codigo)).toEqual(['CDMX', 'TET', 'VCZ', 'VER'])
    expect(datos.sinUsar.map((c) => c.codigo)).toEqual(['COL'])
    // A quien no ve las rutinas de un centro no se le dice que nadie lo usa: no se sabe.
    expect((await cargarDatosMando(await entrarComo('administracion'), HOY)).sinUsar).toEqual([])
  })

  it('la base no acepta un año mal escrito', async () => {
    for (const fecha of ['0026-01-04', '20260-01-04', 'infinity']) {
      await expect(arrancar('CDMX', fecha), fecha).rejects.toThrow(/centros_fecha_arranque/)
    }
  })

  it('con arranque en el futuro todavía no se espera nada', async () => {
    await arrancar('CDMX', '2027-01-04')
    const datos = await cargarDatosMando(cliente, HOY)
    expect(centro(datos, 'CDMX').hoy.esperadas).toBe(0)
    expect(centro(datos, 'CDMX').porcentajeSemana).toBeNull()
    expect(faltas(datos, 'CDMX')).toEqual([])
    expect(semaforoCentro({ ...centro(datos, 'CDMX'), alertasAbiertas: [] }).texto).toBe('Por arrancar')
  })

  it('sin fecha, cuenta desde la primera rutina capturada', async () => {
    await arrancar('CDMX', null)
    await base.db.exec(`begin; set local session_replication_role = replica;
      delete from public.tareas_rutina where centro_id = (select id from public.centros where codigo = 'CDMX') and fecha < '2026-12-15'; commit;`)
    const { rows } = await base.db.query<{ f: string }>(
      `select min(fecha)::text as f from public.tareas_rutina where centro_id = (select id from public.centros where codigo = 'CDMX')`,
    )
    const primera = rows[0]!.f
    const datos = await cargarDatosMando(cliente, HOY)
    expect(centro(datos, 'CDMX').arranque).toBe(primera)
    for (const d of centro(datos, 'CDMX').dias) expect(d.esperadas > 0).toBe(d.fecha >= primera)
  })

  it('sin fecha y sin capturas (proyecto recién instalado) no hay faltantes ni alertas falsas', async () => {
    await base.db.exec('truncate public.tareas_rutina cascade; update public.centros set fecha_arranque = null')
    const datos = await cargarDatosMando(cliente, HOY)
    expect(datos.alertas.filter((a) => a.indicador === 'falta_captura')).toEqual([])
    for (const r of datos.centros) {
      expect(r.arranque).toBeNull()
      expect(r.dias.every((d) => d.estado === 'sin_dato')).toBe(true)
      expect(semaforoCentro({ ...r, alertasAbiertas: [] }).texto).toBe('Por arrancar')
    }
  })

  it('con fecha de arranque pasada y sin capturas, sí avisa: el centro debía estar capturando', async () => {
    await arrancar('VER', '2026-12-15')
    const datos = await cargarDatosMando(cliente, HOY)
    expect(faltas(datos, 'VER').map((a) => a.fecha).sort()).toEqual(['2026-12-15', '2026-12-16', '2026-12-17'])
    // El historial de demostración espera 6 rutinas al día: pasa el umbral crítico.
    expect(semaforoCentro(centro(datos, 'VER')).texto).toBe('Crítico')
  })
})
