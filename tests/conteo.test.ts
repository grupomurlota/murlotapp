/**
 * Conteo de la bodega sin pantalla (RF-CEN-10): sus renglones, las capturas que salen de él, cómo se encola todo o nada
 * y que un celular con capturas sin enviar no pierda nada al actualizarse. Datos INVENTADOS.
 */
import Dexie from 'dexie'
import { capturasDeConteo, compararFila, diferencia, filasDeConteo, textoComparacion, tocaContar } from '../src/features/centros/operacion/conteo'
import { diasSinBitacora } from '../src/features/centros/diasAnteriores'
import type { CatalogoCentro } from '../src/lib/offline/cache'
import { encolarConteo, listarPendientes } from '../src/lib/offline/cola'
import { conteoEmpezado, descartarConteo, guardarConteo, leerConteo, listarConteos } from '../src/lib/offline/conteos'
import { BaseMurlotApp, db, type CapturaLocal, type ConteoBorrador, type FilaConteo } from '../src/lib/offline/db'
import { operacionVacia, type Existencia } from '../src/lib/offline/operacion'
import { configurarSincronizacion, detenerSincronizacion } from '../src/lib/offline/sincronizar'
import { leerEstadoCola } from '../src/lib/offline/useEstadoCola'
import { PLANTILLAS_FASE_1 } from '../src/lib/routines/plantillasFase1'
import { idTarea } from '../src/lib/routines/tareas'
import type { PlantillaRutinaFila } from '../src/lib/supabase/tipos'

const CENTRO = 'c0000000-0000-4000-8000-0000000000aa'
const ANA = 'd0000000-0000-4000-8000-000000000001'
const BETO = 'd0000000-0000-4000-8000-000000000002'
const HOY = '2026-12-21' // lunes

const r08 = PLANTILLAS_FASE_1.find((p) => p.codigo === 'R-08')!
const conUnidades = (...unidades: string[]): PlantillaRutinaFila =>
  ({
    ...r08,
    id: 't-R-08',
    roles_captura: r08.rolesCaptura,
    frecuencia_texto: null,
    quien_captura: null,
    campos: r08.campos.map((c) => (c.id === 'unidad' ? { ...c, opciones: unidades.map((u) => ({ valor: u, etiqueta: u })) } : c)),
  }) as unknown as PlantillaRutinaFila
const PLANTILLA = conUnidades('bulto_20', 'bulto_25', 'kg', 'piezas')
const CON_LITROS = conUnidades('bulto_20', 'bulto_25', 'bulto_40', 'bulto_50', 'kg', 'litros', 'frascos', 'piezas')

const insumo = (id: string, nombre: string, categoria: string, unidad_base = 'kg', mas = {}) => ({ id, nombre, categoria, unidad_base, ...mas })
const INSUMOS = [
  insumo('i1', 'Alimento crecimiento', 'alimento'),
  insumo('i2', 'Maíz', 'ingrediente', 'kg', { unidad_habitual: 'bulto_40' }),
  insumo('i3', 'Aceite', 'ingrediente', 'litros'),
  insumo('i4', 'Cajas', 'empaque', 'piezas'),
  insumo('i5', 'Salvado', 'ingrediente', 'kg', { activo: false }),
]
const NOMBRES = [{ id: 'n1', nombre: 'Maíz quebrado', clave: 'maiz quebrado', insumo_id: 'i2', activo: true }]
const productos = { insumos: INSUMOS, insumosNombres: NOMBRES }
const existencia = (datos: Partial<Existencia>): Existencia => ({
  producto_clave: 'maíz', producto: 'Maíz', unidad_base: 'kg', categoria: 'ingrediente', existencia: 200, ultimo_conteo_fecha: '2026-12-14',
  ultimo_movimiento_fecha: null, insumo_id: 'i2', esperado_hoy: 155, ...datos,
})

const fila = (producto: string, cantidad: string, mas: Partial<FilaConteo> = {}): FilaConteo => ({
  capturaId: crypto.randomUUID(), producto, cantidad, unidad: 'kg', contadoEn: '2026-12-21T15:00:00.000Z', ...mas,
})
const borrador = (filas: FilaConteo[], mas: Partial<ConteoBorrador> = {}): ConteoBorrador => ({
  centroId: CENTRO, autorId: ANA, fecha: HOY, creadoEn: '2026-12-21T14:00:00.000Z', filas, ...mas,
})

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  configurarSincronizacion({ enLinea: () => false, usarLocks: false })
})
afterEach(() => detenerSincronizacion())

describe('renglones del conteo', () => {
  const resumen = (filas: FilaConteo[]) => filas.map((f) => `${f.producto}|${f.unidad}`)

  it('la primera vez salen también los alimentos e ingredientes activos, sin repetir lo que ya se movió', () => {
    const operacion = { ...productos, existencias: [existencia({ producto: 'Maíz', ultimo_conteo_fecha: null }), existencia({ producto_clave: 'cajas', producto: 'Cajas', unidad_base: 'piezas', categoria: 'empaque', ultimo_conteo_fecha: null })] }
    const filas = filasDeConteo(operacion, CON_LITROS)
    expect(resumen(filas)).toEqual(['Alimento crecimiento|kg', 'Aceite|litros', 'Maíz|bulto_40', 'Cajas|piezas'])
    expect(filas.every((f) => f.cantidad === '' && f.contadoEn === null)).toBe(true)
    expect(new Set(filas.map((f) => f.capturaId)).size).toBe(4)
  })

  it('después, uno por producto y unidad con movimientos; la unidad sale de la rutina vigente', () => {
    const prueba = { producto_clave: 'producto prueba', producto: 'Producto Prueba', categoria: null, insumo_id: null }
    const operacion = { ...productos, existencias: [existencia({}), existencia({ ...prueba, unidad_base: 'litros' }), existencia({ ...prueba, unidad_base: 'kg' })] }
    expect(resumen(filasDeConteo(operacion, CON_LITROS))).toEqual(['Maíz|bulto_40', 'Producto Prueba|litros', 'Producto Prueba|kg'])
    // La versión anterior no tiene costales de 40 ni litros.
    expect(resumen(filasDeConteo(operacion, PLANTILLA))).toEqual(['Maíz|kg', 'Producto Prueba|', 'Producto Prueba|kg'])
  })
})

describe('diferencia contra lo esperado', () => {
  it('compara en la unidad de la existencia', () => {
    expect(diferencia(fila('Maíz', '150'), existencia({}))).toEqual({ esperado: 155, contado: 150, diferencia: -5 })
    expect(diferencia(fila('Maíz', '4', { unidad: 'bulto_40' }), existencia({}))).toEqual({ esperado: 155, contado: 160, diferencia: 5 })
    expect(diferencia(fila('Maíz', '0'), existencia({}))).toEqual({ esperado: 155, contado: 0, diferencia: -155 })
  })

  it('sin contar, sin esperado o en otra unidad no hay comparación', () => {
    expect(diferencia(fila('Maíz', ''), existencia({}))).toBeNull()
    expect(diferencia(fila('Maíz', '150'), existencia({ esperado_hoy: null }))).toBeNull()
    // Copia del celular de antes: no trae el dato.
    expect(diferencia(fila('Maíz', '150'), existencia({ esperado_hoy: undefined }))).toBeNull()
    expect(diferencia(fila('Maíz', '3', { unidad: 'piezas' }), existencia({}))).toBeNull()
    expect(diferencia(fila('Maíz', '150'), undefined)).toBeNull()
  })
})

describe('cuándo se compara con lo esperado', () => {
  const alimento = existencia({ producto_clave: 'alimento crecimiento', producto: 'Alimento crecimiento', categoria: 'alimento', insumo_id: 'i1' })
  const operacion = { ...operacionVacia(CENTRO), ...productos, sincronizadoEn: '2026-12-21T14:00:00.000Z', existencias: [existencia({}), alimento] }
  const local = (codigo: string, estado: CapturaLocal['estado'], datos = {}, enviadaEn?: string) => ({ plantillaCodigo: codigo, estado, datos, enviadaEn })
  const comparar = (f: FilaConteo, locales: ReturnType<typeof local>[] = [], op = operacion, sinBitacora: string[] | null = []) => compararFila(f, op, locales, HOY, sinBitacora)
  const maiz = fila('Maíz quebrado', '150')
  const racion = fila('Alimento crecimiento', '150')

  it('con todo enviado y descargado hoy, sí', () => {
    expect(comparar(maiz)).toEqual({ tipo: 'diferencia', esperado: 155, contado: 150, diferencia: -5, unidad: 'kg', ingrediente: true })
    expect(comparar(racion, [local('R-08', 'pendiente', { producto: 'Maíz' }), local('R-01', 'borrador')])).toMatchObject({ diferencia: -5, ingrediente: false })
  })

  it('con algo por enviar lo dice: movimientos de ese producto y, en alimento, bitácoras', () => {
    expect(comparar(maiz, [local('R-08', 'error', { producto: 'MAIZ' })])).toEqual({ tipo: 'por_enviar', que: 'movimientos' })
    expect(comparar(racion, [local('R-02', 'pendiente')])).toEqual({ tipo: 'por_enviar', que: 'bitacoras' })
    expect(comparar(maiz, [local('R-02', 'pendiente')])).toMatchObject({ tipo: 'diferencia' })
  })

  it('si lo esperado puede estar incompleto, no compara', () => {
    // Contado otro día, descarga de otro día, enviado después de descargar, o un movimiento posterior al conteo.
    expect(comparar({ ...maiz, contadoEn: '2026-12-20T15:00:00.000Z' })).toBeNull()
    expect(comparar(maiz, [], { ...operacion, sincronizadoEn: '2026-12-20T14:00:00.000Z' })).toBeNull()
    expect(comparar(maiz, [local('R-08', 'enviada', { producto: 'Maíz' }, '2026-12-21T14:30:00.000Z')])).toBeNull()
    expect(comparar(maiz, [local('R-08', 'enviada', { producto: 'Maíz' }, '2026-12-21T13:30:00.000Z')])).not.toBeNull()
    const entrada = { id: 'm1', fecha: HOY, producto: 'Maíz', tipo: 'entrada', cantidad: 5, unidad: 'kg', cantidad_base: 5, unidad_base: 'kg' }
    expect(comparar(maiz, [], { ...operacion, inventario: [{ ...entrada, capturado_en: '2026-12-21T15:30:00+00:00' }] })).toBeNull()
    expect(comparar(maiz, [], { ...operacion, inventario: [{ ...entrada, capturado_en: '2026-12-21T13:30:00+00:00' }] })).not.toBeNull()
  })

  it('el alimento no se compara si falta una bitácora desde el último conteo, o si no se puede saber', () => {
    const con = (sinBitacora: string[] | null, f = racion) => comparar(f, [], operacion, sinBitacora)
    const texto = (sinBitacora: string[]) => textoComparacion(con(sinBitacora)!).replaceAll('\u00a0', ' ')
    expect(texto([HOY])).toBe('Falta la bitácora de hoy; compara cuando se capture.')
    expect(texto(['2026-12-15'])).toBe('Falta la bitácora del 15 dic; compara cuando se capture.')
    expect(texto([HOY, '2026-12-19', '2026-12-14'])).toBe('Faltan bitácoras de 2 días; compara cuando se capturen.')
    // La del día del último conteo ya está en lo contado.
    expect(con(['2026-12-14'])).toMatchObject({ tipo: 'diferencia' })
    expect(con(null)).toBeNull()
    // Un conteo de hace más días que los que guarda el celular.
    const viejo = { ...operacion, existencias: [{ ...alimento, ultimo_conteo_fecha: '2026-12-12' }] }
    expect(comparar(racion, [], viejo)).toBeNull()
    expect(con([HOY], maiz)).toMatchObject({ tipo: 'diferencia' })
    expect(con(null, maiz)).toMatchObject({ tipo: 'diferencia' })
  })

  it('en palabras, con un redondeo que cuadra', () => {
    const texto = (esperado: number, contado: number, unidad = 'kg', ingrediente = false) =>
      textoComparacion({ tipo: 'diferencia', esperado, contado, diferencia: contado - esperado, unidad, ingrediente }).replaceAll('\u00a0', ' ')
    expect(texto(155, 150)).toBe('La app esperaba 155 kg, contaste 150 kg: faltan 5 kg.')
    expect(texto(150, 155)).toBe('La app esperaba 150 kg, contaste 155 kg: sobran 5 kg.')
    expect(texto(155, 35, 'kg', true)).toBe('La app esperaba 155 kg, contaste 35 kg: se usaron o faltan 120 kg.')
    expect(texto(10, 9, 'piezas')).toBe('La app esperaba 10 piezas, contaste 9 piezas: falta 1 pieza.')
    expect(texto(150.04, 150)).toBe('La app esperaba 150 kg, contaste 150 kg: es lo mismo.')
    expect(texto(155.24, 150.17)).toBe('La app esperaba 155.2 kg, contaste 150.2 kg: faltan 5 kg.')
  })
})

describe('días a los que les falta una bitácora', () => {
  const PARVADA = 'a0000000-0000-4000-8000-000000000001'
  const EN = '2026-12-21T14:00:00.000Z'
  const centro = { id: CENTRO, codigo: 'VER', nombre: 'CIIDENNA Prueba', activo: true }
  const rutina = (codigo: string) => {
    const p = PLANTILLAS_FASE_1.find((x) => x.codigo === codigo)!
    return { ...p, id: `t-${codigo}`, roles_captura: p.rolesCaptura, frecuencia_texto: null, quien_captura: null }
  }
  const tarea = (codigo: string, fecha: string, estado: string) => ({ id: idTarea(CENTRO, codigo, fecha, PARVADA), centro_id: CENTRO, fecha, estado })
  const catalogo = (tareas: ReturnType<typeof tarea>[]) =>
    ({
      centroId: CENTRO, centro, modulos: [{ id: 'm1', centro_id: CENTRO, tipo: 'crecedora', activo: true }], areas: [], lineas: [], planSemanal: [],
      parvadas: [{ id: PARVADA, centro_id: CENTRO, area_id: null, codigo: 'CRE-DEMO-01', etapa: 'crecimiento', activa: true, fecha_nacimiento: '2026-11-01', fecha_alta: '2026-12-18' }],
      plantillas: [rutina('R-01'), rutina('R-02')], plantillasAnteriores: [], tareas, sincronizadoEn: EN,
    }) as unknown as CatalogoCentro
  const TAREAS = [tarea('R-02', '2026-12-18', 'enviada'), tarea('R-02', '2026-12-19', 'omitida'), tarea('R-01', '2026-12-20', 'revisada')]

  it('cuenta desde el alta de la parvada; vale la otra bitácora o la guardada en el celular, no un borrador ni una omitida', () => {
    const deHoy = idTarea(CENTRO, 'R-02', HOY, PARVADA)
    expect(diasSinBitacora(catalogo(TAREAS), centro, HOY, [], EN)).toEqual([HOY, '2026-12-19'])
    expect(diasSinBitacora(catalogo(TAREAS), centro, HOY, [{ tareaId: deHoy, estado: 'borrador' }], EN)).toEqual([HOY, '2026-12-19'])
    expect(diasSinBitacora(catalogo(TAREAS), centro, HOY, [{ tareaId: deHoy, estado: 'enviada' }], EN)).toEqual(['2026-12-19'])
  })

  it('con la operación más vieja que el catálogo no se sabe: una bitácora de otro celular no estaría en lo esperado', () => {
    expect(diasSinBitacora(catalogo(TAREAS), centro, HOY, [], '2026-12-21T13:00:00.000Z')).toBeNull()
    expect(diasSinBitacora(catalogo(TAREAS), centro, HOY, [], null)).toBeNull()
  })
})

describe('capturas del conteo', () => {
  it('lo vacío no se envía, el 0 sí, y cada una lleva la hora y el día en que se contó', () => {
    // El sábado a las 23:30 en México ya es domingo en UTC.
    const sabado = '2026-12-20T05:30:00.000Z'
    const b = borrador([fila('Maíz', '2.5', { unidad: 'bulto_20', contadoEn: sabado }), fila('Aceite', ''), fila('Cajas', '0', { unidad: 'piezas' }), fila('Producto Prueba', '1,250')])
    const { capturas, errores } = capturasDeConteo(b, PLANTILLA, productos)
    expect(errores).toEqual([])
    expect(capturas.map((c) => [c.id, c.fecha, c.capturadoEn, c.datos])).toEqual([
      [b.filas[0]!.capturaId, '2026-12-19', sabado, { producto: 'Maíz', tipo_movimiento: 'conteo', cantidad: 2.5, unidad: 'bulto_20', cantidad_kg: 50 }],
      [b.filas[2]!.capturaId, HOY, '2026-12-21T15:00:00.000Z', { producto: 'Cajas', tipo_movimiento: 'conteo', cantidad: 0, unidad: 'piezas' }],
      [b.filas[3]!.capturaId, HOY, '2026-12-21T15:00:00.000Z', { producto: 'Producto Prueba', tipo_movimiento: 'conteo', cantidad: 1250, unidad: 'kg', cantidad_kg: 1250 }],
    ])
    expect(capturas[0]).toMatchObject({ plantillaCodigo: 'R-08', plantillaId: 't-R-08', centroId: CENTRO, autorId: ANA, tareaId: null, camposActualizadosEn: { cantidad: sabado, unidad: sabado } })
  })

  it('una cantidad que no se entiende, sin unidad o un producto repetido se dicen, no se pierden', () => {
    const b = borrador([fila('Maíz', '10'), fila('MAIZ QUEBRADO', '2', { unidad: 'bulto_25' }), fila('Aceite', 'dos'), fila('Cajas', '5', { unidad: '' }), fila('Alimento crecimiento', '-3')])
    const { capturas, errores } = capturasDeConteo(b, PLANTILLA, productos)
    expect(capturas.map((c) => c.id)).toEqual([b.filas[0]!.capturaId])
    expect(errores.map((e) => e.capturaId)).toEqual(b.filas.slice(1).map((f) => f.capturaId))
    expect(errores[0]!.mensaje).toBe('Este producto ya está en otro renglón. Anota todo en uno solo.')
  })
})

describe('enviar el conteo', () => {
  const CUATRO = () => borrador([fila('Maíz', '10'), fila('Aceite', '4'), fila('Cajas', '0', { unidad: 'piezas' }), fila('Alimento crecimiento', '80'), fila('Producto Prueba', '')])

  it('se encolan todas y se borra el borrador; un doble toque no duplica ni lo revive', async () => {
    const b = CUATRO()
    await guardarConteo(b)
    expect(await leerConteo(CENTRO, ANA)).toEqual(b)
    const { capturas } = capturasDeConteo(b, PLANTILLA, productos)
    await Promise.all([encolarConteo(CENTRO, capturas), encolarConteo(CENTRO, capturas)])
    expect((await listarPendientes()).map((c) => c.id).sort()).toEqual(capturas.map((c) => c.id).sort())
    expect(capturas).toHaveLength(4)
    // Un guardado automático que llega tarde.
    await guardarConteo(b)
    expect(await leerConteo(CENTRO, ANA)).toBeUndefined()
  })

  it('si una no vale o no se puede guardar, no se guarda ninguna y el borrador sigue', async () => {
    const b = CUATRO()
    await guardarConteo(b)
    const { capturas } = capturasDeConteo(b, PLANTILLA, productos)
    await expect(encolarConteo(CENTRO, [])).rejects.toThrow()
    await expect(encolarConteo(CENTRO, capturas.with(3, { ...capturas[3]!, fecha: '' }))).rejects.toThrow()
    await expect(encolarConteo(CENTRO, capturas.with(3, { ...capturas[3]!, centroId: 'otro' }))).rejects.toThrow()
    // Falla a la mitad de la transacción: una función no se puede guardar en IndexedDB.
    await expect(encolarConteo(CENTRO, capturas.with(3, { ...capturas[3]!, datos: { x: () => 0 } }))).rejects.toThrow()
    expect(await db.capturas.count()).toBe(0)
    expect(await leerConteo(CENTRO, ANA)).toEqual(b)
  })

  it('dos personas en el mismo celular tienen cada una el suyo, y cuenta como uno a medias', async () => {
    const deAna = CUATRO()
    const deBeto = borrador([fila('Maíz', '7')], { autorId: BETO })
    await guardarConteo(deAna)
    await guardarConteo(deBeto)
    // Uno recién abierto, sin nada escrito, no está a medias.
    await guardarConteo(borrador([fila('Maíz', '')], { centroId: 'otro' }))
    expect(await listarConteos()).toHaveLength(2)
    expect(await leerEstadoCola(db, ANA)).toMatchObject({ borradores: 1, porEnviar: 0 })
    await encolarConteo(CENTRO, capturasDeConteo(deAna, PLANTILLA, productos).capturas)
    expect(await leerConteo(CENTRO, BETO)).toEqual(deBeto)
    expect(await leerEstadoCola(db, ANA)).toMatchObject({ borradores: 0, porEnviar: 4 })
    await descartarConteo(CENTRO, BETO)
    expect(await leerConteo(CENTRO, BETO)).toBeUndefined()
    expect(conteoEmpezado(borrador([]))).toBe(false)
  })
})

describe('tocaContar', () => {
  const centro = { id: CENTRO }
  const MIERCOLES = '2026-12-23'
  const local = (mas: Partial<CapturaLocal> = {}) => ({ centroId: CENTRO, plantillaCodigo: 'R-08', fecha: MIERCOLES, estado: 'pendiente', datos: { tipo_movimiento: 'conteo' }, ...mas }) as CapturaLocal

  const bodega = (inventario: { producto: string; tipo: string; fecha: string }[] = [], productos: string[] = []) => ({
    inventario, existencias: productos.map((producto) => ({ producto })), insumos: [{ id: 'i-maiz', nombre: 'Maíz', categoria: 'ingrediente', unidad_base: 'kg' }], insumosNombres: [],
  })

  it('contar uno solo no la da por contada; la mitad de sus productos, sí, aunque se escriban distinto o sigan en el celular', () => {
    const contado = (producto: string) => ({ producto, tipo: 'conteo', fecha: MIERCOLES })
    const enElCelular = (producto: string) => local({ datos: { tipo_movimiento: 'conteo', producto } })
    const toca = (inventario: ReturnType<typeof contado>[], locales: CapturaLocal[] = []) =>
      tocaContar({ ...centro, dia_conteo: 3 }, MIERCOLES, bodega(inventario, ['Maíz', 'Sal', 'Cajas', 'Paja']), locales)
    expect(toca([contado('Maíz')])).toBe(true)
    // El mismo, dos veces, sigue siendo uno.
    expect(toca([contado('Maíz')], [enElCelular('MAIZ')])).toBe(true)
    expect(toca([contado('Maíz')], [enElCelular('Sal')])).toBe(false)
  })

  it('el día del centro; lunes si no lo tiene', () => {
    expect([HOY, MIERCOLES].map((hoy) => tocaContar(centro, hoy, bodega(), []))).toEqual([true, false])
    expect([HOY, MIERCOLES].map((hoy) => tocaContar({ ...centro, dia_conteo: 3 }, hoy, bodega(), []))).toEqual([false, true])
    expect(tocaContar({ ...centro, dia_conteo: 0 }, '2026-12-20', bodega(), [])).toBe(true)
  })

  it('se quita con un conteo de hoy, descargado o guardado sin señal', () => {
    const toca = (movimientos: { tipo: string; fecha: string }[], locales: CapturaLocal[]) =>
      tocaContar({ ...centro, dia_conteo: 3 }, MIERCOLES, bodega(movimientos.map((m) => ({ producto: 'Maíz', ...m }))), locales)
    expect(toca([{ tipo: 'conteo', fecha: MIERCOLES }], [])).toBe(false)
    expect(toca([], [local()])).toBe(false)
    expect(toca([{ tipo: 'conteo', fecha: HOY }, { tipo: 'entrada', fecha: MIERCOLES }], [])).toBe(true)
    expect(toca([], [local({ estado: 'borrador' }), local({ centroId: 'otro' }), local({ fecha: HOY }), local({ datos: { tipo_movimiento: 'entrada' } })])).toBe(true)
  })
})

describe('un celular con la app anterior', () => {
  /** La base local como la dejó la versión 3, con sus tablas de entonces. */
  function baseAnterior(nombre: string): Dexie {
    const base = new Dexie(nombre)
    base.version(1).stores({
      centros: 'id', modulos: 'id, centro_id', areas: 'id, centro_id', lineas: 'id', planSemanal: '[centro_id+dia_semana], centro_id',
      parvadas: 'id, centro_id', plantillas: 'id, codigo', tareas: 'id, centro_id, fecha, [centro_id+fecha]',
      cola: 'id, estado, siguienteIntento, creadoEn', fotos: 'id, colaId, estado', sincronizaciones: 'centroId',
    })
    base.version(2).stores({ capturas: 'id, estado, centroId, plantillaCodigo, fecha, capturadoEn, enviadaEn', candados: 'nombre', anteriores: 'clave' })
    base.version(3).stores({ operacion: 'centroId' })
    return base
  }

  it('al actualizarse conserva lo que estaba por enviar, los borradores, sus fotos y lo descargado; y puede regresar', async () => {
    const nombre = 'murlotapp-actualizacion'
    const captura = (id: string, estado: string, mas = {}) => ({
      id, tareaId: null, centroId: CENTRO, plantillaId: 't-R-08', plantillaVersion: 1, plantillaCodigo: 'R-08', fecha: HOY, areaId: null, parvadaId: null,
      datos: { producto: 'Maíz', cantidad: 5 }, camposActualizadosEn: { cantidad: '2026-12-21T15:00:00.000Z' }, fotoIds: ['f1'], autorId: ANA,
      capturadoEn: '2026-12-21T15:00:00.000Z', estado, intentos: 2, revision: 3, ...mas,
    })
    const capturas = [captura('k1', 'pendiente'), captura('k2', 'error', { ultimoError: 'Revisa la cantidad.' }), captura('k3', 'borrador')]
    const foto = { id: 'f1', colaId: 'k1', centroId: CENTRO, blob: null, tipoMime: 'image/jpeg', tamanoBytes: 10, tomadaEn: '2026-12-21T15:00:00.000Z', autorId: ANA, ruta: null, estado: 'pendiente' }
    const caja = { id: 'm1', tipo: 'caja_chica', payload: { autorId: ANA }, intentos: 0, estado: 'pendiente', ultimoError: null, siguienteIntento: null, creadoEn: '2026-12-21T15:00:00.000Z' }
    // Lo descargado por la app anterior no trae los otros nombres de producto.
    const { insumosNombres: _, ...operacion } = operacionVacia(CENTRO)

    const vieja = baseAnterior(nombre)
    await vieja.table('capturas').bulkAdd(capturas)
    await vieja.table('fotos').add(foto)
    await vieja.table('cola').add(caja)
    await vieja.table('operacion').add(operacion)
    vieja.close()

    const nueva = new BaseMurlotApp(nombre)
    expect(await nueva.capturas.orderBy('id').toArray()).toEqual(capturas)
    expect(await nueva.fotos.toArray()).toEqual([foto])
    expect(await nueva.cola.toArray()).toEqual([caja])
    expect(await nueva.operacion.toArray()).toEqual([operacion])
    expect(nueva.verno).toBe(5)
    expect(await leerEstadoCola(nueva, ANA)).toMatchObject({ porEnviar: 3, conError: 1, borradores: 1 })
    await nueva.conteos.put(borrador([fila('Maíz', '5')]))
    expect(await leerEstadoCola(nueva, ANA)).toMatchObject({ borradores: 2 })
    nueva.close()

    // Si se regresa a la publicación anterior, abre la misma base y lo sin enviar sigue ahí.
    const deRegreso = baseAnterior(nombre)
    expect(await deRegreso.table('capturas').orderBy('id').toArray()).toEqual(capturas)
    deRegreso.close()
    await Dexie.delete(nombre)
  })
})
