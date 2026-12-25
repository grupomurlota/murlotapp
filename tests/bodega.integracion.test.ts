// @vitest-environment node
/**
 * La bodega de punta a punta: el conteo hecho sin señal en el celular, la base de demostración (mismas migraciones y
 * permisos que Supabase) y Administración, donde Compras liga los nombres. Productos y cantidades inventados.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { desligarNombre, guardarInsumo, leerProductos, ligarNombre, tieneMovimientos } from '../src/features/admin/datosAlimento'
import { actualizarCentro } from '../src/features/admin/datosCatalogos'
import { mensajeErrorCatalogo } from '../src/features/admin/errores'
import { diasSinBitacora } from '../src/features/centros/diasAnteriores'
import { buscarPlantilla } from '../src/features/centros/rutinasCentro'
import { capturasDeConteo, compararFila, filasDeConteo, textoComparacion, tocaContar } from '../src/features/centros/operacion/conteo'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { diaDeLaSemana, sumarDiasFecha } from '../src/lib/dominio/fechas'
import { sincronizarCatalogo } from '../src/lib/offline/cache'
import { encolarConteo, listarPendientes } from '../src/lib/offline/cola'
import { guardarConteo, leerConteo } from '../src/lib/offline/conteos'
import { db, type ConteoBorrador } from '../src/lib/offline/db'
import { operacionVacia, sincronizarOperacion } from '../src/lib/offline/operacion'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion } from '../src/lib/offline/sincronizar'
import { idTarea } from '../src/lib/routines/tareas'
import { fechaHoyMexico, type CentroResumen } from '../src/lib/supabase/tipos'

const hoy = fechaHoyMexico()
const hace = (dias: number) => sumarDiasFecha(hoy, -dias)
let base: BaseDemo
let responsable: SupabaseClient
let compras: SupabaseClient
let direccion: SupabaseClient
let autorId = ''
let centro: CentroResumen
let parvada = ''

async function entrarComo(email: string): Promise<SupabaseClient> {
  const demo = crearClienteDemo({ obtenerBase: async () => base })
  expect((await demo.auth.signInWithPassword({ email, password: CONTRASENA_DEMO })).error).toBeNull()
  return demo as unknown as SupabaseClient
}

/** Una captura que ya llegó al servidor, de hace `dias` días. */
async function enviar(codigo: string, dias: number, datos: Record<string, unknown>) {
  const fecha = hace(dias)
  const capturadoEn = new Date(`${fecha}T09:00:00-06:00`).toISOString()
  const plantilla = (await base.db.query<{ id: string; version: number }>('select id, version from public.plantillas_rutina where vigente and codigo = $1', [codigo])).rows[0]!
  const { error } = await responsable.rpc('enviar_captura', {
    p: {
      id: crypto.randomUUID(), tarea_id: codigo === 'R-02' ? idTarea(centro.id, codigo, fecha, parvada) : null, centro_id: centro.id, plantilla_id: plantilla.id, plantilla_version: plantilla.version, fecha,
      parvada_id: codigo === 'R-02' ? parvada : null, datos, campos_actualizados_en: Object.fromEntries(Object.keys(datos).map((k) => [k, capturadoEn])),
      fotos: [], capturado_en: capturadoEn, dispositivo: 'prueba',
    },
  })
  expect(error).toBeNull()
}
const mover = (dias: number, tipo: string, producto: string, cantidad: number, unidad = 'kg') =>
  enviar('R-08', dias, { producto, tipo_movimiento: tipo, cantidad, unidad })
const servir = (dias: number, datos: Record<string, unknown>) => enviar('R-02', dias, { alimento_etapa: 'desarrollo', ...datos })

/** Lo que el celular tiene de un producto después de descargar. */
const enElCelular = async (producto: string) =>
  (await sincronizarOperacion(centro.id, responsable, hoy)).existencias
    .filter((e) => e.producto === producto)
    .map((e) => ({ unidad: e.unidad_base, existencia: e.existencia, esperado: e.esperado_hoy }))

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy })
  // En la demostración nadie tiene el rol de Compras: se le pone a una persona de red.
  await base.db.exec(`update public.membresias set rol = 'compras' where rol = 'mvz'`)
  responsable = await entrarComo('graciela.montiel@ejemplo.test')
  compras = await entrarComo('ramiro.castaneda@ejemplo.test')
  direccion = await entrarComo('lucia.ortega@ejemplo.test')
  autorId = (await responsable.auth.getSession()).data.session!.user.id
  centro = (await base.db.query<CentroResumen>(`select id, codigo, nombre, activo from public.centros where codigo = 'VER'`)).rows[0]!
  // Una sola parvada en el centro: con su bitácora, el día está completo.
  parvada = (await base.db.query<{ id: string }>(`select id from public.parvadas where centro_id = $1 and activa order by id limit 1`, [centro.id])).rows[0]!.id
  await base.db.query(`update public.parvadas set activa = false where centro_id = $1 and id <> $2`, [centro.id, parvada])
})
afterAll(async () => {
  detenerSincronizacion()
  await base?.cerrar()
})
// Cada prueba empieza con la bodega sin movimientos y sin alimento servido.
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await base.db.exec(`set session_replication_role = replica;
    delete from public.capturas where plantilla_id in (select id from public.plantillas_rutina where codigo in ('R-01', 'R-02', 'R-08'));
    delete from public.tareas_rutina where plantilla_id in (select id from public.plantillas_rutina where codigo in ('R-01', 'R-02'));
    set session_replication_role = origin;`)
})

describe('el conteo de la bodega', () => {
  it('hecho sin señal llega una sola vez al servidor y da la misma diferencia que mostró el celular', async () => {
    await mover(5, 'conteo', 'Alimento desarrollo', 300)
    await mover(4, 'entrada', 'Alimento desarrollo', 2, 'bulto_50')
    await servir(3, { alimento_cantidad: 45, alimento_unidad: 'kg', alimento_kg: 45 })
    await servir(2, { alimento_cantidad: 1, alimento_unidad: 'costal_40', alimento_kg: 40 })
    // Los demás días también tienen su bitácora, con otro alimento.
    for (const dia of [4, 1, 0]) await servir(dia, { alimento_etapa: 'crecimiento', alimento_cantidad: 5, alimento_unidad: 'kg', alimento_kg: 5 })
    await mover(5, 'conteo', 'Maíz', 90)
    await mover(3, 'salida', 'Maíz', 12.5)
    await mover(4, 'entrada', 'Cajas', 30, 'piezas')

    let senal = true
    const motor = configurarSincronizacion({ transporte: crearTransporteSupabase(() => responsable), enLinea: () => senal, usarLocks: false })
    const catalogo = await sincronizarCatalogo(centro.id, responsable, hoy)
    const operacion = await sincronizarOperacion(centro.id, responsable, hoy)
    const plantilla = buscarPlantilla(catalogo, centro, 'R-08')!
    senal = false

    // Se cuenta con el celular sin señal; las cajas nunca se habían contado y no tienen con qué compararse.
    const contadoEn = new Date().toISOString()
    const contado: Record<string, [string, string]> = { 'Alimento desarrollo': ['6', 'bulto_50'], Maíz: ['80', 'kg'], Cajas: ['28', 'piezas'] }
    const filas = filasDeConteo(operacion, plantilla).map((f) => {
      const c = contado[f.producto]
      return c ? { ...f, cantidad: c[0], unidad: c[1], contadoEn } : f
    })
    const borrador: ConteoBorrador = { centroId: centro.id, autorId, fecha: hoy, creadoEn: contadoEn, filas }
    await guardarConteo(borrador)
    const enCelular = Object.fromEntries(filas.filter((f) => f.cantidad).map((f) => [f.capturaId, compararFila(f, operacion, [], hoy, diasSinBitacora(catalogo, centro, hoy, [], operacion.sincronizadoEn))]))
    const { capturas, errores } = capturasDeConteo((await leerConteo(centro.id, autorId))!, plantilla, operacion)
    expect(errores).toEqual([])
    await encolarConteo(centro.id, capturas)
    await motor.esperarInactivo()
    expect(await listarPendientes()).toHaveLength(3)

    senal = true
    await motor.alVolverSenal()
    await motor.alVolverSenal()
    await motor.esperarInactivo()
    expect(await listarPendientes()).toEqual([])
    expect(await leerConteo(centro.id, autorId)).toBeUndefined()

    const enServidor = await base.db.query<{ id: string; producto: string; contado: number; esperado: number | null; diferencia: number | null }>(
      `select id, producto, contado::float8, esperado::float8, diferencia::float8 from public.v_conteos_inventario where centro_id = $1 and fecha = $2 order by producto`,
      [centro.id, hoy],
    )
    expect(enServidor.rows.map(({ id: _id, ...f }) => f)).toEqual([
      { producto: 'Alimento desarrollo', contado: 300, esperado: 315, diferencia: -15 },
      { producto: 'Cajas', contado: 28, esperado: null, diferencia: null },
      { producto: 'Maíz', contado: 80, esperado: 77.5, diferencia: 2.5 },
    ])
    for (const f of enServidor.rows) {
      if (f.esperado === null) expect(enCelular[f.id], f.producto).toBeNull()
      else expect(enCelular[f.id], f.producto).toMatchObject({ esperado: f.esperado, contado: f.contado, diferencia: f.diferencia })
    }
    // Al descargar, lo contado es la existencia.
    expect(await enElCelular('Alimento desarrollo')).toEqual([{ unidad: 'kg', existencia: 300, esperado: 300 }])
  })

  it('contado antes de la bitácora de hoy no dice que falta alimento; con ella, cuadra', async () => {
    const HOY_COMIERON = { alimento_cantidad: 20, alimento_unidad: 'kg', alimento_kg: 20 }
    const loQueDice = async () => {
      const catalogo = await sincronizarCatalogo(centro.id, responsable, hoy)
      const operacion = await sincronizarOperacion(centro.id, responsable, hoy)
      const fila = { capturaId: crypto.randomUUID(), producto: 'Alimento desarrollo', cantidad: '240', unidad: 'kg', contadoEn: new Date().toISOString() }
      const c = compararFila(fila, operacion, [], hoy, diasSinBitacora(catalogo, centro, hoy, [], operacion.sincronizadoEn))
      return c && textoComparacion(c).replaceAll('\u00a0', ' ')
    }
    await mover(3, 'conteo', 'Alimento desarrollo', 300)
    await servir(2, HOY_COMIERON)
    expect(await loQueDice()).toBe('Faltan bitácoras de 2 días; compara cuando se capturen.')
    await servir(1, HOY_COMIERON)
    expect(await loQueDice()).toBe('Falta la bitácora de hoy; compara cuando se capture.')
    await servir(0, HOY_COMIERON)
    expect(await loQueDice()).toBe('La app esperaba 240 kg, contaste 240 kg: es lo mismo.')
  })

  it('el día que pone Dirección en los datos del centro es el que avisa en el celular', async () => {
    const dia = diaDeLaSemana(hoy)
    const enCelular = async () => tocaContar((await sincronizarCatalogo(centro.id, responsable, hoy)).centro!, hoy, operacionVacia(centro.id), [])
    const datos = { nombre: centro.nombre, estado: null, municipio: null, activo: true, fecha_arranque: null }
    await actualizarCentro(direccion, centro.id, { ...datos, dia_conteo: (dia + 1) % 7 })
    expect(await enCelular()).toBe(false)
    await actualizarCentro(direccion, centro.id, { ...datos, dia_conteo: dia })
    expect(await enCelular()).toBe(true)
  })
})

describe('ligar un nombre en Administración', () => {
  it('junta la existencia en el celular en la siguiente descarga; desligarlo la separa', async () => {
    await mover(3, 'conteo', 'Alimento desarrollo', 100)
    await mover(2, 'entrada', 'Mezcla Prueba', 40)
    expect(await enElCelular('Alimento desarrollo')).toEqual([{ unidad: 'kg', existencia: 100, esperado: 100 }])
    expect(await enElCelular('Mezcla Prueba')).toEqual([{ unidad: 'kg', existencia: 40, esperado: null }])

    const antes = (await leerProductos(compras))!
    expect(antes.porLigar).toEqual([{ producto_clave: 'mezcla prueba', producto: 'Mezcla Prueba', veces: 1, centros: 1, ultima_fecha: hace(2) }])
    const alimento = antes.insumos.find((i) => i.nombre === 'Alimento desarrollo')!
    await expect(ligarNombre(direccion, 'Mezcla Prueba', alimento.id)).rejects.toBeTruthy()
    const ligado = await ligarNombre(compras, 'Mezcla Prueba', alimento.id)

    expect(await enElCelular('Alimento desarrollo')).toEqual([{ unidad: 'kg', existencia: 140, esperado: 140 }])
    expect(await enElCelular('Mezcla Prueba')).toEqual([])
    const despues = (await leerProductos(compras))!
    expect([despues.porLigar, despues.nombres.map((n) => n.nombre)]).toEqual([[], ['Mezcla Prueba']])

    await desligarNombre(compras, ligado.id)
    expect(await enElCelular('Alimento desarrollo')).toEqual([{ unidad: 'kg', existencia: 100, esperado: 100 }])
  })

  it('sin ligar, el mismo nombre con otro acento es un solo renglón y el conteo se puede enviar', async () => {
    await mover(4, 'conteo', 'Meláza Prueba', 30)
    await mover(3, 'entrada', 'Melaza  Prueba', 10)
    await mover(2, 'salida', 'Melaza Prueba', 5)
    expect(await enElCelular('Melaza Prueba')).toEqual([{ unidad: 'kg', existencia: 35, esperado: null }])
    const operacion = await sincronizarOperacion(centro.id, responsable, hoy)
    const plantilla = buscarPlantilla(await sincronizarCatalogo(centro.id, responsable, hoy), centro, 'R-08')!
    const contadoEn = new Date().toISOString()
    const filas = filasDeConteo(operacion, plantilla).map((f) => ({ ...f, cantidad: '20', contadoEn }))
    expect(filas.map((f) => f.producto)).toEqual(['Melaza Prueba'])
    const { capturas, errores } = capturasDeConteo({ centroId: centro.id, autorId, fecha: hoy, creadoEn: contadoEn, filas }, plantilla, operacion)
    expect([capturas.length, errores]).toEqual([1, []])
  })

  it('un nombre que ya es de otro producto se rechaza diciendo de cuál, al darlo de alta y al ligarlo', async () => {
    const paja = (await leerProductos(compras))!.insumos.find((i) => i.nombre === 'Paja')!
    const error = (hacer: Promise<unknown>) => hacer.then(() => null, (e: unknown) => mensajeErrorCatalogo(e))
    const { id: _id, ...datos } = paja
    expect(await error(guardarInsumo(compras, { ...datos, nombre: 'maiz' }))).toBe('Ya existe el producto «Maíz». Usa otro nombre.')
    expect(await error(guardarInsumo(compras, { ...datos, nombre: 'maiz' }, paja.id))).toBe('Ya existe el producto «Maíz». Usa otro nombre.')
    expect(await error(ligarNombre(compras, 'MAIZ', paja.id))).toBe('«MAIZ» es el nombre del producto «Maíz»: no se puede ligar a otro.')
  })

  it('Compras da de alta y desactiva un producto; inactivo sigue reconociendo lo que ya se capturó', async () => {
    const datos = { nombre: 'Producto Inventado', categoria: 'ingrediente', unidad_base: 'kg', unidad_habitual: 'bulto_40', etapa_alimento: null, activo: true } as const
    const nuevo = await guardarInsumo(compras, datos)
    expect(await tieneMovimientos(compras, nuevo.id)).toBe(false)
    await mover(2, 'conteo', 'producto  INVENTADO', 2, 'bulto_40')
    expect(await tieneMovimientos(compras, nuevo.id)).toBe(true)
    await guardarInsumo(compras, { ...datos, activo: false }, nuevo.id)
    expect(await enElCelular('Producto Inventado')).toEqual([{ unidad: 'kg', existencia: 80, esperado: 80 }])
  })
})

describe('lo que captura una app que no conoce los costales de 40', () => {
  it('dos costales de 40 sin kilos calculados cuentan en la bodega: al entrar suman 80 y al servirse descuentan 80', async () => {
    await mover(4, 'conteo', 'Alimento desarrollo', 100)
    await mover(3, 'entrada', 'Alimento desarrollo', 2, 'bulto_40')
    expect(await enElCelular('Alimento desarrollo')).toEqual([{ unidad: 'kg', existencia: 180, esperado: 180 }])
    await servir(2, { alimento_como: 'pesado', alimento_cantidad: 2, alimento_unidad: 'costal_40' })
    expect(await enElCelular('Alimento desarrollo')).toEqual([{ unidad: 'kg', existencia: 180, esperado: 100 }])
  })
})
