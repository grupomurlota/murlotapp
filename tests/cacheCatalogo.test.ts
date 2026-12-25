import { plantillasDelCentro } from '../src/features/centros/rutinasCentro'
import { ErrorSinConexion, leerCatalogo, plantillaPorId, sincronizarCatalogo } from '../src/lib/offline/cache'
import { db } from '../src/lib/offline/db'
import { leerOperacion, siExiste, sincronizarOperacion } from '../src/lib/offline/operacion'
import { ErrorAccesoPausado, alPausarAcceso } from '../src/lib/supabase/estadoAcceso'
import { RESPUESTA_SIN_FUNCION, crearClienteFalso, respuestaEstado } from './apoyo/clienteFalso'

/* Datos INVENTADOS. */
const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const tablas = {
  centros: [{ id: CENTRO, codigo: 'CDMX', nombre: 'CIIDENNA Ejemplo', activo: true }],
  modulos_centro: [{ id: 'm1', centro_id: CENTRO, tipo: 'crecedora', activo: true }],
  areas: [{ id: 'a1', centro_id: CENTRO, modulo_id: 'm1', nombre: 'Corral Ejemplo', tipo_area: 'corral', capacidad: 100, activa: true }],
  lineas_geneticas: [{ id: 'l1', nombre: 'Línea Ejemplo', color_huevo: 'blanco' }],
  plan_semanal: [{ centro_id: CENTRO, dia_semana: 3, actividad: 'vacunas' }],
  parvadas: [],
  plantillas_rutina: [
    { id: 'p1', codigo: 'R-02', version: 1, vigente: true, nombre: 'Bitácora', campos: [], centros: ['CDMX'] },
    // Fila incompleta: se descarta para no romper la pantalla Hoy.
    { id: 'p2', codigo: 'R-99', version: 1, vigente: true, nombre: 'Rota' },
  ],
  tareas_rutina: [],
  insumos: [{ id: 'i1', nombre: 'Insumo Ejemplo', categoria: 'alimento', unidad_base: 'kg' }],
}
const HOY = '2026-12-18'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('Caché del catálogo del centro', () => {
  it('descarga, guarda en el celular y se puede leer sin red', async () => {
    const { comoSupabase } = crearClienteFalso({ tablas })
    const antes = await leerCatalogo(CENTRO)
    expect(antes.sincronizadoEn).toBeNull()

    await sincronizarCatalogo(CENTRO, comoSupabase, '2026-12-18')
    const guardado = await leerCatalogo(CENTRO)
    expect(guardado.centro?.nombre).toBe('CIIDENNA Ejemplo')
    expect(guardado.areas).toHaveLength(1)
    expect(guardado.planSemanal[0].actividad).toBe('vacunas')
    expect(guardado.plantillas.map((p) => p.codigo)).toEqual(['R-02'])
    expect(guardado.sincronizadoEn).not.toBeNull()
  })

  it('si la descarga falla, conserva lo que ya estaba guardado', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas })
    await sincronizarCatalogo(CENTRO, comoSupabase, '2026-12-18')
    control.errorConsultas = { message: 'Failed to fetch' }
    await expect(sincronizarCatalogo(CENTRO, comoSupabase, '2026-12-18')).rejects.toBeTruthy()
    expect((await leerCatalogo(CENTRO)).areas).toHaveLength(1)
  })

  it('guarda todas las versiones de una rutina, y las anteriores van aparte de las vigentes', async () => {
    const version = (id: string, numero: number, vigente: boolean) => ({
      id, codigo: 'R-10', version: numero, vigente, nombre: `Limpieza ${numero}`, campos: [], centros: ['CDMX'], fase: 1,
    })
    const { cliente, comoSupabase } = crearClienteFalso({
      tablas: { ...tablas, plantillas_rutina: [version('limpieza-v1', 1, false), version('limpieza-v2', 2, true)] },
    })
    // El cliente falso no filtra: se anota lo que se le pide a la base.
    const filtros: unknown[][] = []
    const consultar = cliente.from.getMockImplementation()!
    cliente.from.mockImplementation((tabla) => {
      const consulta = consultar(tabla)
      const eq = consulta.eq
      if (tabla === 'plantillas_rutina') consulta.eq = (...filtro: unknown[]) => (filtros.push(filtro), eq())
      return consulta
    })

    const descargado = await sincronizarCatalogo(CENTRO, comoSupabase, HOY)
    expect(filtros).toEqual([])
    expect(await db.plantillas.count()).toBe(2)
    for (const catalogo of [descargado, await leerCatalogo(CENTRO)]) {
      expect(catalogo.plantillas.map((p) => p.version)).toEqual([2])
      expect(catalogo.plantillasAnteriores.map((p) => p.version)).toEqual([1])
      expect(plantillasDelCentro(catalogo, tablas.centros[0]).map((p) => p.version)).toEqual([2])
      expect(plantillaPorId(catalogo, 'limpieza-v1')?.version).toBe(1)
      expect(plantillaPorId(catalogo, 'limpieza-v2')?.version).toBe(2)
      expect(plantillaPorId(catalogo, 'no-existe')).toBeNull()
    }
  })

  it('baja las tareas de hoy y de los 7 días anteriores, y el centro con su fecha de arranque', async () => {
    const { cliente, comoSupabase } = crearClienteFalso({ tablas: { ...tablas, centros: [{ ...tablas.centros[0], fecha_arranque: '2026-12-01' }] } })
    const pedido: unknown[][] = []
    const consultar = cliente.from.getMockImplementation()!
    cliente.from.mockImplementation((tabla) => {
      const consulta = consultar(tabla)
      if (tabla === 'tareas_rutina') {
        consulta.gte = (...f: unknown[]) => (pedido.push(['gte', ...f]), consulta)
        consulta.lte = (...f: unknown[]) => (pedido.push(['lte', ...f]), consulta)
      }
      if (tabla === 'centros') consulta.select = (...f: unknown[]) => (pedido.push(['centros', ...f]), consulta)
      return consulta
    })
    await sincronizarCatalogo(CENTRO, comoSupabase, '2027-01-03')
    expect(pedido).toEqual([['centros', '*'], ['gte', 'fecha', '2026-12-27'], ['lte', 'fecha', '2027-01-03']])
    expect((await leerCatalogo(CENTRO)).centro?.fecha_arranque).toBe('2026-12-01')
  })

  it('sin cliente de Supabase avisa que no hay conexión', async () => {
    await expect(sincronizarCatalogo(CENTRO, null)).rejects.toBeInstanceOf(ErrorSinConexion)
  })
})

it('la operación y el catálogo se guardan con la hora en que empezó la descarga: lo enviado a la mitad puede no venir en ella', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    const { cliente, comoSupabase } = crearClienteFalso({ tablas })
    const consultar = cliente.from.getMockImplementation()!
    cliente.from.mockImplementation((tabla) => {
      vi.setSystemTime(new Date('2026-12-18T12:00:20.000Z'))
      return consultar(tabla)
    })
    await sincronizarOperacion(CENTRO, comoSupabase, HOY)
    expect((await leerOperacion(CENTRO)).sincronizadoEn).toBe('2026-12-18T12:00:00.000Z')
    vi.setSystemTime(new Date('2026-12-18T12:00:00.000Z'))
    await sincronizarCatalogo(CENTRO, comoSupabase, HOY)
    expect((await leerCatalogo(CENTRO)).sincronizadoEn).toBe('2026-12-18T12:00:00.000Z')
  } finally {
    vi.useRealTimers()
  }
})

describe('Una base que todavía no tiene lo nuevo', () => {
  // Las columnas de siempre de las aves; las del libro no vienen.
  const aves = {
    parvada_id: 'pv1', centro_id: CENTRO, hembras_actuales: 90, machos_actuales: 9, mortalidad_hembras_acumulada: 4, mortalidad_machos_acumulada: 0,
    salidas_acumuladas: 6, ultima_bitacora: '2026-12-17',
  }

  it('la descarga termina, se ven las aves de siempre y se conserva la lista de centros que había', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas: { ...tablas, v_aves_parvada: [aves] } })
    const red = [{ id: CENTRO, codigo: 'CDMX', nombre: 'CIIDENNA Ejemplo' }]
    control.respuestasRpc.centros_de_la_red = { data: red, error: null }
    await sincronizarOperacion(CENTRO, comoSupabase, HOY)
    control.respuestasRpc.centros_de_la_red = RESPUESTA_SIN_FUNCION
    await sincronizarOperacion(CENTRO, comoSupabase, HOY)
    const guardada = await leerOperacion(CENTRO)
    expect(guardada.aves).toEqual([aves])
    expect(guardada.centrosRed).toEqual(red)
  })

  it('sin la tabla de otros nombres de producto, las aves y las existencias se guardan igual', async () => {
    // Como las manda la base anterior: sin producto reconocido ni lo esperado.
    const existencia = { producto_clave: 'maíz', producto: 'Maíz', unidad_base: 'kg', categoria: 'ingrediente', existencia: '120.5', ultimo_conteo_fecha: null, ultimo_movimiento_fecha: '2026-12-17' }
    const { cliente, comoSupabase } = crearClienteFalso({ tablas: { ...tablas, v_aves_parvada: [aves], v_existencias: [existencia] } })
    const consultar = cliente.from.getMockImplementation()!
    const { cliente: sinTabla } = crearClienteFalso({ errorConsultas: { code: '42P01', message: 'relation "public.insumos_nombres" does not exist' } })
    cliente.from.mockImplementation((tabla) => (tabla === 'insumos_nombres' ? sinTabla.from(tabla) : consultar(tabla)))
    await sincronizarOperacion(CENTRO, comoSupabase, HOY)
    const guardada = await leerOperacion(CENTRO)
    expect(guardada.aves).toEqual([aves])
    expect(guardada.insumosNombres).toEqual([])
    expect(guardada.existencias).toEqual([{ ...existencia, existencia: 120.5, esperado_hoy: null }])
  })

  it('solo perdona que falte en la base: cualquier otro error detiene la descarga', async () => {
    for (const code of ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205']) await expect(siExiste(Promise.reject({ code }), 'previo')).resolves.toBe('previo')
    for (const error of [{ code: '42501' }, new TypeError('Failed to fetch')]) await expect(siExiste(Promise.reject(error), 'previo')).rejects.toBe(error)
  })
})

describe('Cuenta en pausa', () => {
  let avisos: ReturnType<typeof vi.fn<() => void>>
  let dejarDeEscuchar: () => void
  beforeEach(() => {
    avisos = vi.fn<() => void>()
    dejarDeEscuchar = alPausarAcceso(avisos)
  })
  afterEach(() => dejarDeEscuchar())

  async function guardarBuenaCopia() {
    const { comoSupabase } = crearClienteFalso({ tablas })
    await sincronizarCatalogo(CENTRO, comoSupabase, HOY)
    await sincronizarOperacion(CENTRO, comoSupabase, HOY)
  }
  async function esperarLaBuenaCopia() {
    expect((await leerCatalogo(CENTRO)).plantillas).toHaveLength(1)
    expect((await leerOperacion(CENTRO)).insumos).toHaveLength(1)
  }

  it.each(['desactivada', 'contrasena_temporal', 'invitada'])('en pausa (%s) no reemplaza el catálogo ni la operación guardados, y avisa', async (estadoAcceso) => {
    await guardarBuenaCopia()
    expect(avisos).not.toHaveBeenCalled()
    const { comoSupabase } = crearClienteFalso({ estadoAcceso })
    await expect(sincronizarCatalogo(CENTRO, comoSupabase, HOY)).rejects.toBeInstanceOf(ErrorAccesoPausado)
    await expect(sincronizarOperacion(CENTRO, comoSupabase, HOY)).rejects.toBeInstanceOf(ErrorAccesoPausado)
    await esperarLaBuenaCopia()
    expect(avisos).toHaveBeenCalledTimes(2)
  })

  it('si la pausa empieza a media descarga tampoco reemplaza lo guardado', async () => {
    await guardarBuenaCopia()
    for (const sincronizar of [sincronizarCatalogo, sincronizarOperacion]) {
      const { cliente, comoSupabase } = crearClienteFalso({ estadoAcceso: 'desactivada' })
      cliente.rpc.mockResolvedValueOnce(respuestaEstado('activa'))
      await expect(sincronizar(CENTRO, comoSupabase, HOY)).rejects.toBeInstanceOf(ErrorAccesoPausado)
    }
    await esperarLaBuenaCopia()
  })

  it('si no se pudo preguntar el estado conserva lo guardado y no avisa de una pausa', async () => {
    await guardarBuenaCopia()
    const { comoSupabase, control } = crearClienteFalso()
    control.respuestasRpc.mi_estado_de_acceso = { data: null, error: { message: 'Failed to fetch' } }
    await expect(sincronizarCatalogo(CENTRO, comoSupabase, HOY)).rejects.toBeTruthy()
    await expect(sincronizarOperacion(CENTRO, comoSupabase, HOY)).rejects.toBeTruthy()
    await esperarLaBuenaCopia()
    expect(avisos).not.toHaveBeenCalled()
  })

  it('si la función todavía no está en la base, descarga y guarda igual', async () => {
    const { comoSupabase, control } = crearClienteFalso({ tablas })
    control.respuestasRpc.mi_estado_de_acceso = RESPUESTA_SIN_FUNCION
    await sincronizarCatalogo(CENTRO, comoSupabase, HOY)
    await sincronizarOperacion(CENTRO, comoSupabase, HOY)
    await esperarLaBuenaCopia()
  })
})
