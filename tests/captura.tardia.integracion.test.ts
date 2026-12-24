// @vitest-environment node
/**
 * Lo capturado después de su día, de punta a punta: el celular sin señal, la base de demostración (mismas
 * migraciones y permisos que Supabase) y Mando. Y una rutina nueva, que no falta en ningún lado antes del primer
 * día en que se espera. Todo inventado.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { diasConFaltantes } from '../src/features/centros/diasAnteriores'
import { rutinasDeHoy } from '../src/features/centros/rutinasCentro'
import { cargarDatosMando } from '../src/features/mando/useDatosMando'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import { sincronizarCatalogo } from '../src/lib/offline/cache'
import { encolarCaptura, leerCapturaLocal } from '../src/lib/offline/cola'
import { db } from '../src/lib/offline/db'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion } from '../src/lib/offline/sincronizar'
import { idTarea } from '../src/lib/routines/tareas'
import { fechaHoyMexico, type CentroResumen } from '../src/lib/supabase/tipos'

const hoy = fechaHoyMexico()
const hace = (dias: number) => sumarDiasFecha(hoy, -dias)
let base: BaseDemo
let responsable: SupabaseClient
let direccion: SupabaseClient
let autorId = ''
let centro: CentroResumen
const plantillas = new Map<string, { id: string; version: number }>()

async function entrarComo(email: string): Promise<SupabaseClient> {
  const demo = crearClienteDemo({ obtenerBase: async () => base })
  expect((await demo.auth.signInWithPassword({ email, password: CONTRASENA_DEMO })).error).toBeNull()
  return demo as unknown as SupabaseClient
}

/** Como si nadie hubiera capturado esa rutina ningún día. */
const quitar = (codigo: string) =>
  base.db.exec(`set session_replication_role = replica;
    delete from public.capturas where plantilla_id in (select id from public.plantillas_rutina where codigo = '${codigo}');
    delete from public.tareas_rutina where plantilla_id in (select id from public.plantillas_rutina where codigo = '${codigo}');
    set session_replication_role = origin;`)

const tarea = (codigo: string, fecha: string) => idTarea(centro.id, codigo, fecha)
const enMando = async () => (await cargarDatosMando(direccion, hoy)).centros.find((c) => c.centro.id === centro.id)!
const diaEnMando = async (fecha: string) => (await enMando()).dias.find((d) => d.fecha === fecha)!
const esTardia = async (id: string) => (await base.db.query('select 1 from public.v_tareas_tardias where tarea_id = $1', [id])).rows.length === 1
/** Los días anteriores en que el celular dice que falta esa rutina, con lo descargado y lo guardado en él. */
const faltaEnElCelular = async (codigo: string) =>
  diasConFaltantes(await sincronizarCatalogo(centro.id, responsable, hoy), centro, hoy, ['responsable_centro'], await db.capturas.toArray())
    .filter((d) => d.rutinas.some((r) => r.codigo === codigo))
    .map((d) => d.fecha)

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy })
  responsable = await entrarComo('graciela.montiel@ejemplo.test')
  direccion = await entrarComo('lucia.ortega@ejemplo.test')
  autorId = (await responsable.auth.getSession()).data.session!.user.id
  centro = (await base.db.query<CentroResumen>(`update public.centros set fecha_arranque = $1::date where codigo = 'VER' returning id, codigo, nombre, activo`, [hace(20)])).rows[0]!
  const filas = await base.db.query<{ codigo: string; id: string; version: number }>('select codigo, id, version from public.plantillas_rutina where vigente')
  for (const f of filas.rows) plantillas.set(f.codigo, f)
  await quitar('R-19')
  await quitar('R-26')
})
afterAll(async () => {
  detenerSincronizacion()
  await base?.cerrar()
})
beforeEach(() => Promise.all(db.tables.map((t) => t.clear())))

/** Guarda el cierre de ese día en el celular, sin señal; al volver, se envía. */
async function capturarCierre(fecha: string, capturadoEn: string) {
  let senal = false
  const motor = configurarSincronizacion({ transporte: crearTransporteSupabase(() => responsable), enLinea: () => senal, usarLocks: false })
  const id = tarea('R-19', fecha)
  const { id: plantillaId, version: plantillaVersion } = plantillas.get('R-19')!
  await encolarCaptura({
    id, tareaId: id, centroId: centro.id, plantillaId, plantillaVersion, plantillaCodigo: 'R-19', fecha, areaId: null, parvadaId: null,
    datos: { observaciones: 'Todo bien (inventado)' }, camposActualizadosEn: { observaciones: capturadoEn }, fotoIds: [], autorId, capturadoEn,
  })
  return async () => {
    senal = true
    await motor.alVolverSenal()
    await motor.esperarInactivo()
    const local = await leerCapturaLocal(id)
    expect(local?.estado, local?.ultimoError).toBe('enviada')
  }
}

describe('una rutina que se captura otro día en el celular', () => {
  it('deja de faltar en el celular al guardarla; en la base y en Mando cuenta como hecha, pero no a tiempo', async () => {
    const dia = hace(2)
    expect(await faltaEnElCelular('R-19')).toContain(dia)
    const antes = await diaEnMando(dia)

    const enviar = await capturarCierre(dia, new Date().toISOString())
    expect(await faltaEnElCelular('R-19')).not.toContain(dia)
    expect(await diaEnMando(dia)).toEqual(antes)

    await enviar()
    expect(await esTardia(tarea('R-19', dia))).toBe(true)
    const despues = await diaEnMando(dia)
    expect(despues).toMatchObject({ esperadas: antes.esperadas, hechas: antes.hechas + 1, tardias: antes.tardias + 1, faltantes: antes.faltantes - 1 })
    expect(despues.estado).not.toBe('completo')

    // Otro celular, sin nada guardado: al descargar ya no la pide.
    await db.capturas.clear()
    expect(await faltaEnElCelular('R-19')).not.toContain(dia)
  })

  it('hecha a tiempo sin señal y enviada tres días después, es a tiempo', async () => {
    const dia = hace(3)
    const antes = await diaEnMando(dia)
    await (await capturarCierre(dia, `${dia}T17:00:00-06:00`))()
    expect(await esTardia(tarea('R-19', dia))).toBe(false)
    expect(await diaEnMando(dia)).toMatchObject({ hechas: antes.hechas + 1, tardias: antes.tardias, faltantes: antes.faltantes - 1 })
  })
})

describe('la apertura del centro, antes y después del primer día en que se espera', () => {
  const esperarDesde = (fecha: string) => base.db.query(`update public.plantillas_rutina set esperada_desde = $1::date where codigo = 'R-26'`, [fecha])
  const enHoy = async () => rutinasDeHoy(await sincronizarCatalogo(centro.id, responsable, hoy), centro, hoy, ['responsable_centro']).some((r) => r.codigo === 'R-26')
  const esperadasEnMando = async () => new Map((await enMando()).dias.map((d) => [d.fecha, d.esperadas]))

  it('no sale en Hoy, ni en días anteriores, ni cuenta en Mando hasta ese día', async () => {
    // Como queda al aplicar la migración: se espera desde mañana.
    await esperarDesde(sumarDiasFecha(hoy, 1))
    expect(await enHoy()).toBe(false)
    expect(await faltaEnElCelular('R-26')).toEqual([])
    const sinApertura = await esperadasEnMando()
    const alertas = (await enMando()).alertasAbiertas.length

    // Dos días después de su primer día.
    await esperarDesde(hace(2))
    expect(await enHoy()).toBe(true)
    expect(await faltaEnElCelular('R-26')).toEqual([hace(1), hace(2)])
    const conApertura = await esperadasEnMando()
    const deMas = [...conApertura].filter(([fecha, n]) => n !== sinApertura.get(fecha)).map(([fecha, n]) => [fecha, n - sinApertura.get(fecha)!])
    expect(deMas).toEqual([[hace(2), 1], [hace(1), 1], [hoy, 1]])
    expect((await enMando()).alertasAbiertas.length).toBeGreaterThanOrEqual(alertas)
  })
})
