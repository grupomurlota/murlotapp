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
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { db } from '../src/lib/offline/db'
import { encolarCaptura, leerCapturaLocal } from '../src/lib/offline/cola'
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
