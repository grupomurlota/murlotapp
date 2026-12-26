// @vitest-environment node
/**
 * Integración de la cola sin señal con la base de demostración (PGlite en memoria, mismas
 * migraciones y RLS que Supabase): el motor sube la foto al bucket `evidencias` y envía la captura
 * por la RPC real `public.enviar_captura`. Reenviar (respuesta perdida) no duplica.
 * Todo inventado (personas y datos de src/lib/demo).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cargarEntregas, registrarEntrega } from '../src/features/clientes/datosPedidos'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { leerCatalogo, plantillaPorId, sincronizarCatalogo } from '../src/lib/offline/cache'
import { db } from '../src/lib/offline/db'
import { encolarCaptura, leerCapturaLocal } from '../src/lib/offline/cola'
import { encolarEntrega, listarEntregasSinEnviar, sincronizarEntregas } from '../src/lib/offline/entregasCentro'
import { MENSAJES_ENVIO } from '../src/lib/offline/errores'
import { guardarFoto } from '../src/lib/offline/fotos'
import { encolarMovimientoCaja } from '../src/lib/offline/cajaChica'
import type { PayloadCajaLocal } from '../src/lib/offline/db'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion, type Transporte } from '../src/lib/offline/sincronizar'

/** ¿Ya existe la migración con la RPC? (Mientras otro bloque la escribe, la prueba queda lista pero se salta.) */
const carpetaMigraciones = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))
const hayRpc = readdirSync(carpetaMigraciones).some(
  (archivo) => archivo.endsWith('.sql') && readFileSync(`${carpetaMigraciones}${archivo}`, 'utf8').includes('function public.enviar_captura'),
)

// Parvada reproductora Domi de Veranda (supabase/seed/demo.sql, inventada).
const PARVADA_VER = 'de000000-0000-4000-8000-000000000301'

describe('cuenta en pausa contra la base de demostración', () => {
  let base: BaseDemo
  let cliente: SupabaseClient
  let VER = ''
  const efrain = PERSONAS_DEMO.find((p) => p.email === 'efrain.hernandez@ejemplo.test')!.id
  let ids: { captura: string; caja: string; fotos: string[] }
  let senal = false

  beforeAll(async () => {
    base = await abrirBaseDemo({ enMemoria: true, hoy: fechaHoyMexico() })
    const demo = crearClienteDemo({ obtenerBase: async () => base })
    expect((await demo.auth.signInWithPassword({ email: 'efrain.hernandez@ejemplo.test', password: CONTRASENA_DEMO })).error).toBeNull()
    cliente = demo as unknown as SupabaseClient
    VER = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'VER'`)).rows[0]!.id
  })
  afterAll(async () => {
    detenerSincronizacion()
    await base?.cerrar()
  })
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    senal = false
  })

  const pausar = (causa: string) =>
    base.db.query(causa === 'temporal' ? 'select public.exigir_cambio_de_contrasena($1)' : 'update public.personas set activa = false where id = $1', [efrain])
  /** Reactivarla, o que la persona cambie su contraseña temporal desde la app. */
  const reactivar = async (causa: string) => {
    if (causa !== 'temporal') return base.db.query('update public.personas set activa = true where id = $1', [efrain])
    expect((await cliente.auth.updateUser({ password: `Inventada-${crypto.randomUUID()}` })).error).toBeNull()
    expect((await cliente.rpc('marcar_contrasena_cambiada')).error).toBeNull()
  }
  const motorCon = (transporte: Transporte) => configurarSincronizacion({ transporte, enLinea: () => senal, usarLocks: false })

  /** Una captura con foto y un movimiento de caja con comprobante, guardados sin señal. */
  async function encolarTodo(): Promise<void> {
    const plantilla = (await base.db.query<{ id: string; version: number }>(`select id, version from public.plantillas_rutina where vigente and codigo = 'R-01'`)).rows[0]!
    const ahora = new Date().toISOString()
    const foto = (campoId: string) =>
      guardarFoto(new Blob([new Uint8Array(1024).fill(7)], { type: 'image/jpeg' }), { centroId: VER, tomadaEn: ahora, tomadaPor: efrain, campoId })
    ids = { captura: crypto.randomUUID(), caja: crypto.randomUUID(), fotos: [await foto('foto'), await foto('comprobante')] }
    const datos = { parvada: PARVADA_VER, hembras_presentes: 410, machos_presentes: 41, mortalidad_hembras: 0, mortalidad_machos: 0 }
    await encolarCaptura({
      id: ids.captura,
      tareaId: null,
      centroId: VER,
      plantillaId: plantilla.id,
      plantillaVersion: plantilla.version,
      plantillaCodigo: 'R-01',
      fecha: fechaHoyMexico(),
      areaId: null,
      parvadaId: PARVADA_VER,
      datos,
      camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, ahora])),
      fotoIds: [ids.fotos[0]!],
      capturadoEn: ahora,
      autorId: efrain,
    })
    await encolarMovimientoCaja({ id: ids.caja, centroId: VER, fecha: fechaHoyMexico(), concepto: 'Escobas (inventado)', categoria: 'limpieza', tipo: 'gasto', monto: 1, fotoId: ids.fotos[1]!, autorId: efrain })
  }
  const estados = async () => [(await leerCapturaLocal(ids.captura))?.estado, (await db.cola.get(ids.caja))?.estado]
  const enServidor = async () =>
    (
      await base.db.query(
        `select (select count(*)::int from public.capturas where id = $1 and creado_por = $4) as capturas,
                (select count(*)::int from finanzas.movimientos_caja where id = $2 and creado_por = $4) as caja,
                (select count(*)::int from storage.objects where name like any (select '%' || f || '.jpg' from unnest($3::text[]) f)) as fotos`,
        [ids.captura, ids.caja, ids.fotos, efrain],
      )
    ).rows[0]
  /** Vuelve la cuenta: todo se envía, y otro intento no duplica. */
  async function alVolverSeEnviaUnaSolaVez(motor: ReturnType<typeof motorCon>, causa: string): Promise<void> {
    await reactivar(causa)
    // Como mucho una vuelta por cada envío que quedaba; las dos últimas ya no tienen nada que mandar.
    for (let i = 0; i < 4; i++) await motor.alVolverSenal()
    expect(await estados()).toEqual(['enviada', 'enviado'])
    expect(await enServidor()).toEqual({ capturas: 1, caja: 1, fotos: 2 })
  }

  it.each(['temporal', 'desactivada'])('%s con la app abierta: captura, foto y caja quedan pendientes y al volver se envían una sola vez', async (causa) => {
    const motor = motorCon(crearTransporteSupabase(() => cliente))
    await encolarTodo()
    await pausar(causa)
    senal = true
    await motor.alVolverSenal()
    expect(await estados()).toEqual(['pendiente', 'pendiente'])
    expect(await enServidor()).toEqual({ capturas: 0, caja: 0, fotos: 0 })
    await alVolverSeEnviaUnaSolaVez(motor, causa)
  })

  it.each(['temporal', 'desactivada'])('la versión anterior de la app (sin autor ni consulta de estado) tampoco termina en error con la cuenta %s', async (causa) => {
    const real = crearTransporteSupabase(() => cliente)
    const motor = motorCon({
      usuarioActual: real.usuarioActual,
      subirFoto: (ruta, blob) => real.subirFoto(ruta, blob),
      enviarCaptura: ({ autor_id: _autor, ...payload }) => real.enviarCaptura(payload),
      registrarCaja: ({ creado_por: _autor, ...movimiento }) => real.registrarCaja!(movimiento),
    })
    await encolarTodo()
    await pausar(causa)
    senal = true
    // Cada vuelta se detiene en el primer envío que falla: en la segunda le toca al de menos intentos.
    for (let i = 0; i < 2; i++) {
      await motor.alVolverSenal()
      expect(await estados()).toEqual(['pendiente', 'pendiente'])
    }
    expect(await enServidor()).toEqual({ capturas: 0, caja: 0, fotos: 0 })
    await alVolverSeEnviaUnaSolaVez(motor, causa)
  })

  it.each([
    ['subirFoto', 'temporal', ['pendiente', 'pendiente'], { capturas: 0, caja: 0, fotos: 0 }],
    ['enviarCaptura', 'temporal', ['pendiente', 'pendiente'], { capturas: 0, caja: 0, fotos: 1 }],
    ['registrarCaja', 'temporal', ['enviada', 'pendiente'], { capturas: 1, caja: 0, fotos: 2 }],
    ['subirFoto', 'desactivada', ['pendiente', 'pendiente'], { capturas: 0, caja: 0, fotos: 0 }],
    ['enviarCaptura', 'desactivada', ['pendiente', 'pendiente'], { capturas: 0, caja: 0, fotos: 1 }],
    ['registrarCaja', 'desactivada', ['enviada', 'pendiente'], { capturas: 1, caja: 0, fotos: 2 }],
  ] as const)('si la pausa llega entre la revisión y %s (%s), la base la detiene y queda pendiente', async (paso, causa, quedan, guardado) => {
    const real = crearTransporteSupabase(() => cliente)
    let falta = true
    const antesDe = async (este: string) => {
      if (este !== paso || !falta) return
      falta = false
      await pausar(causa)
    }
    const motor = motorCon({
      ...real,
      subirFoto: async (...datos) => (await antesDe('subirFoto'), real.subirFoto(...datos)),
      enviarCaptura: async (payload) => (await antesDe('enviarCaptura'), real.enviarCaptura(payload)),
      registrarCaja: async (movimiento) => (await antesDe('registrarCaja'), real.registrarCaja!(movimiento)),
    })
    await encolarTodo()
    senal = true
    await motor.alVolverSenal()
    expect(falta).toBe(false)
    expect(await estados()).toEqual(quedan)
    expect(await enServidor()).toEqual(guardado)
    await alVolverSeEnviaUnaSolaVez(motor, causa)
  })
})

describe.skipIf(!hayRpc)('cola sin señal contra la base de demostración', () => {
  let base: BaseDemo
  let cliente: SupabaseClient

  beforeAll(async () => {
    base = await abrirBaseDemo({ enMemoria: true, hoy: fechaHoyMexico() })
    const existe = await base.db.query<{ f: string | null }>(`select to_regprocedure('public.enviar_captura(jsonb)')::text as f`)
    expect(existe.rows[0]?.f).toBeTruthy()
    const demo = crearClienteDemo({ obtenerBase: async () => base })
    const campoVeranda = PERSONAS_DEMO.find((p) => p.email === 'efrain.hernandez@ejemplo.test')!
    const entrada = await demo.auth.signInWithPassword({ email: campoVeranda.email, password: CONTRASENA_DEMO })
    expect(entrada.error).toBeNull()
    cliente = demo as unknown as SupabaseClient
  })

  afterAll(async () => {
    detenerSincronizacion()
    await base?.cerrar()
  })

  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
  })

  it('sube la foto, envía la captura por la RPC y un reenvío no duplica', async () => {
    const real = crearTransporteSupabase(() => cliente)
    // La primera respuesta de la RPC «se pierde» (el servidor ya guardó).
    let perder = true
    const transporte: Transporte = {
      ...real,
      async enviarCaptura(payload) {
        const r = await real.enviarCaptura(payload)
        if (perder) {
          perder = false
          throw new TypeError('Failed to fetch')
        }
        return r
      },
    }
    const motor = configurarSincronizacion({ transporte, enLinea: () => true, usarLocks: false, dispositivo: () => 'celular-prueba' })

    const centro = await cliente.from('centros').select('id').eq('codigo', 'VER').single()
    const plantilla = await cliente.from('plantillas_rutina').select('id, version').eq('codigo', 'R-01').eq('vigente', true).single()
    expect(centro.error).toBeNull()
    expect(plantilla.error).toBeNull()
    const centroId = (centro.data as { id: string }).id
    const { id: plantillaId, version } = plantilla.data as { id: string; version: number }

    const autorId = (await cliente.auth.getSession()).data.session!.user.id
    const fecha = fechaHoyMexico()
    const ahora = new Date().toISOString()
    const fotoId = await guardarFoto(new Blob([new Uint8Array(1024).fill(9)], { type: 'image/jpeg' }), {
      centroId,
      tomadaEn: ahora,
      tomadaPor: autorId,
      campoId: 'foto',
    })
    const id = crypto.randomUUID()
    const datos = { parvada: PARVADA_VER, hembras_presentes: 410, machos_presentes: 41, mortalidad_hembras: 0, mortalidad_machos: 0 }
    await encolarCaptura({
      id,
      tareaId: null,
      centroId,
      plantillaId,
      plantillaVersion: version,
      plantillaCodigo: 'R-01',
      fecha,
      areaId: null,
      parvadaId: PARVADA_VER,
      datos,
      camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, ahora])),
      fotoIds: [fotoId],
      autorId,
      capturadoEn: ahora,
    })
    await motor.esperarInactivo()
    // Se guardó en el servidor, pero el celular no se enteró: sigue pendiente.
    expect((await leerCapturaLocal(id))?.estado).toBe('pendiente')

    await motor.alVolverSenal()
    await motor.esperarInactivo()
    const local = await leerCapturaLocal(id)
    expect(local?.estado, local?.ultimoError).toBe('enviada')
    expect(local?.resultado).toEqual({ id, resultado: 'sin_cambios', conflictos: 0 })

    const ruta = `${centroId}/${fecha.slice(0, 7)}/${fotoId}.jpg`
    const enServidor = await base.db.query<{ n: number; fotos: string[]; dispositivo: string; creado_por: string }>(
      `select count(*) over ()::int as n, fotos, dispositivo, creado_por from public.capturas where id = $1`,
      [id],
    )
    expect(enServidor.rows).toHaveLength(1)
    expect(enServidor.rows[0]).toMatchObject({ n: 1, fotos: [ruta], dispositivo: 'celular-prueba', creado_por: autorId })
    const objetos = await base.db.query<{ user_metadata: unknown }>(
      `select user_metadata from storage.objects where bucket_id = 'evidencias' and name = $1`,
      [ruta],
    )
    expect(objetos.rows).toEqual([{ user_metadata: { autor_id: autorId } }])
    // La foto del celular ya se liberó.
    expect((await db.fotos.get(fotoId))?.blob).toBeNull()
  })

  it('una rutina que la persona no captura queda en «error» con mensaje claro', async () => {
    const motor = configurarSincronizacion({ transporte: crearTransporteSupabase(() => cliente), enLinea: () => true, usarLocks: false })
    const centro = await cliente.from('centros').select('id').eq('codigo', 'VER').single()
    // R-24 la captura solo el responsable de centro (SUPUESTO del bloque 1); Efraín es de campo.
    const plantilla = await cliente.from('plantillas_rutina').select('id, version').eq('codigo', 'R-24').eq('vigente', true).single()
    const id = crypto.randomUUID()
    await encolarCaptura({
      id,
      tareaId: null,
      centroId: (centro.data as { id: string }).id,
      plantillaId: (plantilla.data as { id: string }).id,
      plantillaVersion: (plantilla.data as { version: number }).version,
      plantillaCodigo: 'R-24',
      fecha: fechaHoyMexico(),
      areaId: null,
      parvadaId: null,
      datos: { observaciones: 'Prueba inventada' },
      camposActualizadosEn: {},
      fotoIds: [],
      capturadoEn: new Date().toISOString(),
    })
    await motor.esperarInactivo()
    const local = await leerCapturaLocal(id)
    expect(local?.estado).toBe('error')
    expect(local?.ultimoError).toMatch(/No tienes permiso/)
  })

  it('una R-08 versión 1 con error se abre, se corrige y se envía como versión 1', async () => {
    const centroId = ((await cliente.from('centros').select('id').eq('codigo', 'VER').single()).data as { id: string }).id
    const catalogo = await sincronizarCatalogo(centroId, cliente)
    expect(catalogo.plantillas.find((p) => p.codigo === 'R-08')?.version).toBe(2)
    const anterior = catalogo.plantillasAnteriores.find((p) => p.codigo === 'R-08' && p.version === 1)!
    const real = crearTransporteSupabase(() => cliente)
    let rechazar = true
    const transporte: Transporte = {
      ...real,
      async enviarCaptura(payload) {
        if (rechazar) throw Object.assign(new Error('Dato inventado que no se aceptó'), { code: '22023' })
        return real.enviarCaptura(payload)
      },
    }
    const motor = configurarSincronizacion({ transporte, enLinea: () => true, usarLocks: false })
    const id = crypto.randomUUID()
    const hora = (minuto: number) => new Date(Date.now() - (10 - minuto) * 60_000).toISOString()
    const datos = { producto: 'Producto Prueba', tipo_movimiento: 'conteo', cantidad: 70, unidad: 'bulto_25', cantidad_kg: 1750 }
    await encolarCaptura({
      id, tareaId: null, centroId, plantillaId: anterior.id, plantillaVersion: 1, plantillaCodigo: 'R-08', fecha: fechaHoyMexico(), areaId: null, parvadaId: null,
      datos, camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, hora(1)])), fotoIds: [], capturadoEn: hora(1),
    })
    await motor.esperarInactivo()
    const conError = (await leerCapturaLocal(id))!
    expect(conError.estado).toBe('error')

    // Se abre con su versión, no con la vigente, y se reenvía con los mismos ids.
    const suya = plantillaPorId(await leerCatalogo(centroId), conError.plantillaId)!
    expect([suya.version, suya.campos.find((c) => c.id === 'producto')]).toEqual([1, expect.not.objectContaining({ catalogo: expect.anything() })])
    rechazar = false
    await encolarCaptura({ ...conError, datos: { ...datos, cantidad: 7, cantidad_kg: 175 }, camposActualizadosEn: { ...conError.camposActualizadosEn, cantidad: hora(5), cantidad_kg: hora(5) } })
    await motor.esperarInactivo()
    const enviada = await leerCapturaLocal(id)
    expect(enviada?.estado, enviada?.ultimoError).toBe('enviada')
    const fila = await base.db.query(`select plantilla_id, plantilla_version, datos ->> 'cantidad' as cantidad from public.capturas where id = $1`, [id])
    expect(fila.rows).toEqual([{ plantilla_id: anterior.id, plantilla_version: 1, cantidad: '7' }])
  })

  it('caja chica: sin señal se guarda, al volver sube el comprobante y va a finanzas una sola vez', async () => {
    const real = crearTransporteSupabase(() => cliente)
    let perder = true
    let senal = false
    const transporte: Transporte = {
      ...real,
      async registrarCaja(m) {
        await real.registrarCaja!(m)
        if (perder) {
          perder = false
          throw new TypeError('Failed to fetch')
        }
      },
    }
    const motor = configurarSincronizacion({ transporte, enLinea: () => senal, usarLocks: false })
    const centro = await cliente.from('centros').select('id').eq('codigo', 'VER').single()
    const centroId = (centro.data as { id: string }).id
    const sesion = await cliente.auth.getSession()
    const autorId = sesion.data.session!.user.id
    const fotoId = await guardarFoto(new Blob([new Uint8Array(1024).fill(5)], { type: 'image/jpeg' }), {
      centroId,
      tomadaEn: new Date().toISOString(),
      tomadaPor: autorId,
      campoId: 'comprobante',
    })
    const id = crypto.randomUUID()
    const movimiento = { id, centroId, fecha: fechaHoyMexico(), concepto: 'Escobas (inventado)', categoria: 'limpieza', tipo: 'gasto' as const, monto: 123.456, fotoId, autorId }
    await encolarMovimientoCaja(movimiento)
    await encolarMovimientoCaja(movimiento) // doble toque: no duplica
    await motor.esperarInactivo()
    expect((await db.cola.get(id))?.estado).toBe('pendiente')

    senal = true
    await motor.alVolverSenal() // la respuesta se pierde: queda pendiente
    await motor.esperarInactivo()
    await motor.reintentarAhora()
    await motor.esperarInactivo()
    const local = await db.cola.get(id)
    expect(local?.estado, local?.ultimoError ?? '').toBe('enviado')
    // El monto ya no vive en el celular.
    expect((local!.payload as PayloadCajaLocal).movimiento).not.toHaveProperty('monto')
    expect((await db.fotos.get(fotoId))?.blob).toBeNull()

    const ruta = `${centroId}/finanzas/${fotoId}.jpg`
    const filas = await base.db.query<{ monto: string; comprobante_ruta: string; creado_por: string }>(
      `select monto::text, comprobante_ruta, creado_por from finanzas.movimientos_caja where id = $1`,
      [id],
    )
    expect(filas.rows).toHaveLength(1)
    expect(filas.rows[0]).toMatchObject({ monto: '123.46', comprobante_ruta: ruta, creado_por: autorId })
    // Nada de caja chica en la tabla general de capturas.
    const enCapturas = await base.db.query<{ n: number }>(`select count(*)::int as n from public.capturas where id = $1`, [id])
    expect(enCapturas.rows[0]?.n).toBe(0)
  })
})

describe('movimientos de parvada sin señal contra la base de demostración', () => {
  let base: BaseDemo
  let real: Transporte
  let centroId = ''
  let autorId = ''
  let senal = false
  const plantillas = new Map<string, { id: string; version: number }>()

  beforeAll(async () => {
    base = await abrirBaseDemo({ enMemoria: true, hoy: fechaHoyMexico() })
    const demo = crearClienteDemo({ obtenerBase: async () => base })
    // Los movimientos los captura quien es responsable del centro.
    const entrada = await demo.auth.signInWithPassword({ email: 'graciela.montiel@ejemplo.test', password: CONTRASENA_DEMO })
    expect(entrada.error).toBeNull()
    const cliente = demo as unknown as SupabaseClient
    real = crearTransporteSupabase(() => cliente)
    autorId = (await cliente.auth.getSession()).data.session!.user.id
    centroId = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'VER'`)).rows[0]!.id
    const filas = await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')
    for (const f of filas.rows) plantillas.set(f.codigo, f)
  })
  afterAll(async () => {
    detenerSincronizacion()
    await base?.cerrar()
  })
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    senal = false
  })

  const motorCon = (transporte: Transporte, dispositivo: string) =>
    configurarSincronizacion({ transporte, enLinea: () => senal, usarLocks: false, dispositivo: () => dispositivo })

  async function parvadaDe(codigo: string, hembras: number): Promise<string> {
    const id = crypto.randomUUID()
    await base.db.query(
      `insert into public.parvadas (id, centro_id, codigo, fecha_nacimiento, hembras_iniciales, etapa) values ($1, $2, $3, '2026-01-05', $4, 'crecimiento')`,
      [id, centroId, codigo, hembras],
    )
    return id
  }

  /** Guarda la captura en el celular y regresa su id. */
  async function capturar(codigo: 'R-02' | 'R-07', parvada: string, datos: Record<string, unknown>): Promise<string> {
    const id = crypto.randomUUID()
    const ahora = new Date().toISOString()
    const plantilla = plantillas.get(codigo)!
    const todos = { parvada, ...datos }
    await encolarCaptura({
      id,
      tareaId: null,
      centroId,
      plantillaId: plantilla.id,
      plantillaVersion: plantilla.version,
      plantillaCodigo: codigo,
      fecha: fechaHoyMexico(),
      areaId: null,
      parvadaId: parvada,
      datos: todos,
      camposActualizadosEn: Object.fromEntries(Object.keys(todos).map((k) => [k, ahora])),
      fotoIds: [],
      autorId,
      capturadoEn: ahora,
    })
    return id
  }

  const separar = (parvada: string, hembras: number, codigo_nuevo: string) =>
    capturar('R-07', parvada, { tipo: 'separar', codigo_nuevo, hembras, machos: 0, aves: hembras })

  const aves = async (parvada: string) =>
    (await base.db.query('select hembras_actuales, sin_cuadrar from public.v_aves_parvada where parvada_id = $1', [parvada])).rows[0]

  it('dos celulares separan 60 y 50 de una parvada de 100: se aceptan las dos y quedan 10 sin cuadrar', async () => {
    const origen = await parvadaDe('PRUEBA-DOS', 100)
    // Cada celular guarda la suya sin saber de la otra; la base del celular se vacía para hacer de segundo.
    const enviarDesde = async (celular: string, hembras: number) => {
      senal = false
      await db.capturas.clear()
      const motor = motorCon(real, celular)
      const id = await separar(origen, hembras, `PRUEBA-DOS-${hembras}`)
      senal = true
      await motor.alVolverSenal()
      const local = await leerCapturaLocal(id)
      expect(local?.estado, local?.ultimoError).toBe('enviada')
      return id
    }
    const primera = await enviarDesde('celular-1', 60)
    const segunda = await enviarDesde('celular-2', 50)
    expect(await aves(origen)).toEqual({ hembras_actuales: 0, sin_cuadrar: 10 })
    expect(await aves(primera)).toEqual({ hembras_actuales: 60, sin_cuadrar: 0 })
    expect(await aves(segunda)).toEqual({ hembras_actuales: 50, sin_cuadrar: 0 })
  })

  it('mientras la separación falla, la bitácora de la parvada nueva espera; después llegan en orden', async () => {
    const origen = await parvadaDe('PRUEBA-ORDEN', 100)
    const salieron: string[] = []
    let caida = true
    const motor = motorCon(
      {
        ...real,
        async enviarCaptura(payload) {
          salieron.push(payload.id)
          if (caida) throw new TypeError('Failed to fetch')
          return real.enviarCaptura(payload)
        },
      },
      'celular-1',
    )
    const nueva = await separar(origen, 40, 'PRUEBA-ORDEN-B')
    const bitacora = await capturar('R-02', nueva, { hembras_presentes: 40, mortalidad: 1 })
    senal = true
    await motor.alVolverSenal()
    expect(new Set(salieron)).toEqual(new Set([nueva]))
    expect((await leerCapturaLocal(bitacora))?.estado).toBe('pendiente')

    caida = false
    salieron.length = 0
    await motor.alVolverSenal()
    expect(salieron).toEqual([nueva, bitacora])
    for (const id of [nueva, bitacora]) expect((await leerCapturaLocal(id))?.estado).toBe('enviada')
    expect(await aves(origen)).toEqual({ hembras_actuales: 60, sin_cuadrar: 0 })
    expect(await aves(nueva)).toEqual({ hembras_actuales: 39, sin_cuadrar: 0 })
  })

  it('una bitácora de una parvada que el servidor no tiene dice que la parvada todavía no está', async () => {
    const motor = motorCon(real, 'celular-1')
    const id = await capturar('R-02', crypto.randomUUID(), { hembras_presentes: 40, mortalidad: 0 })
    senal = true
    await motor.alVolverSenal()
    expect(await leerCapturaLocal(id)).toMatchObject({ estado: 'error', ultimoError: MENSAJES_ENVIO.parvadaNoExiste })
  })
})

describe('una entrega registrada sin señal, contra la base de demostración', () => {
  let base: BaseDemo
  let cliente: SupabaseClient

  beforeAll(async () => {
    base = await abrirBaseDemo({ enMemoria: true, hoy: fechaHoyMexico() })
  })
  afterAll(async () => {
    detenerSincronizacion()
    await base?.cerrar()
  })
  beforeEach(() => Promise.all(db.tables.map((t) => t.clear())))

  // La sesión es una por navegador: al entrar otra persona, sale la anterior.
  const entrar = async (nombre: string) => {
    const demo = crearClienteDemo({ obtenerBase: async () => base })
    expect((await demo.auth.signInWithPassword({ email: `${nombre}@ejemplo.test`, password: CONTRASENA_DEMO })).error).toBeNull()
    return demo as unknown as SupabaseClient
  }

  it('si Comercial la registró antes, no se encima; corregida, sale con su foto', async () => {
    const hoy = fechaHoyMexico()
    const rocio = PERSONAS_DEMO.find((p) => p.email === 'rocio.galvan@ejemplo.test')!.id
    const cdmx = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'CDMX'`)).rows[0]!.id
    const leer = async (de: SupabaseClient) => (await cargarEntregas(de, cdmx)).find((e) => e.nombre === 'Comedor Ejemplo Norte' && e.fecha === hoy)!
    let senal = false
    cliente = await entrar('rocio.galvan')
    const motor = configurarSincronizacion({ enLinea: () => senal, usarLocks: false, transporte: crearTransporteSupabase(() => cliente) })
    const enviar = async () => {
      senal = true
      await motor.alVolverSenal()
      await motor.esperarInactivo()
      senal = false
    }
    const { entregas } = await sincronizarEntregas(cdmx, rocio, cliente, cargarEntregas)
    const deHoy = entregas.find((e) => e.nombre === 'Comedor Ejemplo Norte' && e.fecha === hoy)!
    const cambio = (nota: string) => ({ estado: 'entregada' as const, fecha_efectiva: hoy, lineas: deHoy.pedidas, nota_cliente: nota, nota_interna: null, fotos: [], origenes: [] })
    const foto = { id: crypto.randomUUID(), blob: new Blob(['foto inventada'], { type: 'image/jpeg' }) }
    await encolarEntrega(deHoy, cambio('La anotó logística'), [foto], rocio)
    await motor.esperarInactivo()

    const paulina = await entrar('paulina.cervantes')
    await registrarEntrega(paulina, crypto.randomUUID(), await leer(paulina), cambio('La anotó Comercial'), [])

    cliente = await entrar('rocio.galvan')
    await enviar()
    expect(await listarEntregasSinEnviar(rocio)).toMatchObject([
      { estado: 'error', ultimoError: 'Alguien más ya registró esta entrega. Revisa lo que anotó antes de cambiarla.' },
    ])
    const guardada = await leer(cliente)
    expect(guardada).toMatchObject({ estado: 'entregada', nota_cliente: 'La anotó Comercial', fotos: [] })

    // Ya la vio entregada: su corrección reemplaza el envío rechazado y sale con la misma foto.
    await encolarEntrega(guardada, cambio('La corrigió logística'), [foto], rocio)
    await enviar()
    expect(await listarEntregasSinEnviar(rocio)).toEqual([])
    expect(await leer(cliente)).toMatchObject({ entrega_id: guardada.entrega_id, nota_cliente: 'La corrigió logística', fotos: [`${deHoy.carpeta}/${foto.id}.jpg`] })
  })
})
