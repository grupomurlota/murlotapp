// @vitest-environment node
/**
 * Pendientes del centro en la demostración: lo que se agrega ahí se guarda, con la misma migración, los mismos
 * permisos y el mismo envío que en Supabase. Textos inventados.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { cargarHistoria, cargarPendientesRed, registrarCambio, registrarPendiente } from '../src/features/mando/usePendientesRed'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import type { CambioIncidencia, Incidencia } from '../src/lib/dominio/incidencias'
import { db } from '../src/lib/offline/db'
import { encolarCambioIncidencia, encolarIncidencia, leerPendientesCentro, listarRegistrosSinEnviar, sincronizarPendientesCentro } from '../src/lib/offline/pendientesCentro'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion } from '../src/lib/offline/sincronizar'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'

const hoy = fechaHoyMexico()
let base: BaseDemo
let centroId = ''

async function entrarComo(nombre: string): Promise<{ cliente: SupabaseClient; id: string }> {
  const demo = crearClienteDemo({ obtenerBase: async () => base })
  const { data, error } = await demo.auth.signInWithPassword({ email: `${nombre}@ejemplo.test`, password: CONTRASENA_DEMO })
  expect(error).toBeNull()
  return { cliente: demo as unknown as SupabaseClient, id: data.user!.id }
}

const nuevo = (cambios: Partial<Incidencia> = {}): Incidencia => ({
  id: crypto.randomUUID(), centro_id: centroId, area_id: null, categoria: 'abasto', texto: 'Faltan guantes (inventado)', cantidad: '2 cajas', para_el: null,
  prioridad: 'normal', le_toca_a: 'compras', estado: 'abierta', foto_ruta: null, abierta_el: hoy, cerrada_el: null, creado_por: null, ...cambios,
})
const guardado = async (id: string) =>
  (await base.db.query<{ estado: string; creado_por: string }>('select estado, creado_por::text as creado_por from public.incidencias where id = $1', [id])).rows

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy })
  centroId = (await base.db.query<{ id: string }>(`select id::text as id from public.centros where codigo = 'VER'`)).rows[0]!.id
})
afterAll(async () => {
  detenerSincronizacion()
  await base?.cerrar()
})

it('lo que campo agrega en el celular llega a la base, vuelve a bajar y Compras lo atiende', async () => {
  const campo = await entrarComo('efrain.hernandez')
  const pendiente = nuevo()
  let enLinea = false
  const motor = configurarSincronizacion({ transporte: crearTransporteSupabase(() => campo.cliente), enLinea: () => enLinea, usarLocks: false })
  await encolarIncidencia(pendiente, null, campo.id)
  const nota: CambioIncidencia = {
    id: crypto.randomUUID(), incidencia_id: pendiente.id, centro_id: centroId, estado: null, prioridad: null, le_toca_a: null, nota: 'Quedan dos pares (inventado)',
    hecho_en: new Date().toISOString(), creado_por: null,
  }
  await encolarCambioIncidencia(nota, campo.id)
  await motor.esperarInactivo()
  expect(await listarRegistrosSinEnviar(campo.id)).toHaveLength(2)
  expect(await guardado(pendiente.id)).toEqual([])

  enLinea = true
  await motor.alVolverSenal()
  await motor.esperarInactivo()
  expect(await listarRegistrosSinEnviar(campo.id)).toEqual([])
  expect(await guardado(pendiente.id)).toEqual([{ estado: 'abierta', creado_por: campo.id }])

  await db.cola.clear()
  await sincronizarPendientesCentro(centroId, campo.cliente, hoy)
  const enCelular = await leerPendientesCentro(centroId, campo.id)
  expect(enCelular?.incidencias.map((i) => i.id)).toContain(pendiente.id)

  const compras = await entrarComo('noemi.fuentes')
  expect((await cargarPendientesRed(compras.cliente)).pendientes.map((p) => p.id)).toContain(pendiente.id)
  const enCamino = { ...nota, id: crypto.randomUUID(), estado: 'en_atencion' as const, nota: null, hecho_en: new Date().toISOString() }
  const { creado_por: _, ...cambio } = enCamino
  expect(await registrarCambio(compras.cliente, cambio)).toBeNull()
  expect(await guardado(pendiente.id)).toEqual([{ estado: 'en_atencion', creado_por: campo.id }])
  expect((await cargarHistoria(compras.cliente, pendiente.id)).map((c) => c.id)).toEqual([enCamino.id, nota.id])
})

it('Compras agrega uno desde el Mando y reintentarlo no lo duplica', async () => {
  const compras = await entrarComo('noemi.fuentes')
  const { estado: _e, foto_ruta: _f, cerrada_el: _c, creado_por: _p, ...fila } = nuevo()
  expect(await registrarPendiente(compras.cliente, fila)).toBeNull()
  expect(await registrarPendiente(compras.cliente, fila)).toBeNull()
  expect(await guardado(fila.id)).toEqual([{ estado: 'abierta', creado_por: compras.id }])
})

it('Administración no ve los pendientes y campo solo ve los de su centro', async () => {
  const administracion = await entrarComo('hector.villasenor')
  expect((await cargarPendientesRed(administracion.cliente)).pendientes).toEqual([])
  const campo = await entrarComo('efrain.hernandez')
  const { data } = await campo.cliente.from('incidencias').select('centro_id')
  expect(new Set((data as { centro_id: string }[]).map((f) => f.centro_id))).toEqual(new Set([centroId]))
})

it('la demostración trae datos por revisar y dos visitas; quien no los revisa no los ve', async () => {
  const direccion = await entrarComo('lucia.ortega')
  const { data: porRevisar } = await direccion.cliente.from('v_datos_por_revisar').select('*')
  const reglas = (porRevisar as { regla: string; tipo: string }[]).map((d) => d.tipo)
  expect(reglas).toContain('repite')
  expect(reglas).toContain('salto')
  const { data: visitas } = await direccion.cliente.from('v_visitas_centro').select('nombre, salio_en').order('entro_en')
  expect(visitas).toMatchObject([{ salio_en: null }, { salio_en: expect.any(String) }])

  // La responsable de Veranda ve la racha de su centro, y no el kilometraje de CDMX.
  const responsable = await entrarComo('graciela.montiel')
  const suyos = ((await responsable.cliente.from('v_datos_por_revisar').select('regla')).data as { regla: string }[]).map((d) => d.regla)
  expect(suyos).toContain('repite')
  expect(suyos).not.toContain('km')

  const campo = await entrarComo('efrain.hernandez')
  expect((await campo.cliente.from('v_datos_por_revisar').select('*')).data).toEqual([])
  expect((await campo.cliente.from('v_visitas_centro').select('*')).data).toEqual([])
})
