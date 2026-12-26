// @vitest-environment node
/**
 * Un celular con capturas empezadas cuando se publica un cambio de esas rutinas (RF-ADM-02): lo que está a medias, con
 * error, en la cola o en un lote abierto termina con sus preguntas, una sola vez. Contra PGlite. Todo inventado.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { buscarPlantilla } from '../src/features/centros/rutinasCentro'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import { leerCatalogo, plantillaPorId, sincronizarCatalogo } from '../src/lib/offline/cache'
import { encolarCaptura, guardarBorrador, leerCapturaLocal } from '../src/lib/offline/cola'
import type { CapturaLocal } from '../src/lib/offline/db'
import { configurarSincronizacion, crearTransporteSupabase, detenerSincronizacion } from '../src/lib/offline/sincronizar'
import { contenidoDe, siguienteExtra } from '../src/lib/routines/cambiosPlantilla'
import type { Campo } from '../src/lib/routines/tipos'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../src/lib/supabase/tipos'

const HOY = fechaHoyMexico()
const PARVADA = 'de000000-0000-4000-8000-000000000301'
let base: BaseDemo
let senal = false

async function entrar(nombre: string) {
  const demo = crearClienteDemo({ obtenerBase: async () => base })
  const { data, error } = await demo.auth.signInWithPassword({ email: `${nombre}@ejemplo.test`, password: CONTRASENA_DEMO })
  expect(error).toBeNull()
  return { cliente: demo as unknown as SupabaseClient, id: data.user!.id }
}

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
}, 120_000)
afterAll(async () => {
  detenerSincronizacion()
  await base?.cerrar()
})

/** Publica esa rutina con una pregunta de más, como lo hace la pantalla. */
async function publicar(admin: SupabaseClient, fila: PlantillaRutinaFila, paso: string, obligatorio: boolean) {
  const contenido = contenidoDe({ ...fila, campos: fila.campos as unknown as Campo[] })
  contenido.campos.push({ id: siguienteExtra(fila.campos.map((c) => c.id)), etiqueta: 'Pregunta inventada', ayuda: '', obligatorio, tipo: 'texto', paso })
  const guardado = await admin.rpc('guardar_borrador_plantilla', { p_codigo: fila.codigo, p_base: fila.id, p_contenido: contenido })
  expect(guardado.error).toBeNull()
  const { id, actualizado_en } = guardado.data as { id: string; actualizado_en: string }
  const { error } = await admin.rpc('publicar_plantilla', { p_edicion: id, p_visto: actualizado_en, p_motivo: 'Prueba inventada' })
  expect(error).toBeNull()
}

it('a medias, con error, en la cola y un lote abierto: baja la versión nueva y todos terminan con la suya, una vez', async () => {
  const campo = await entrar('efrain.hernandez')
  const admin = await entrar('ernesto.salinas')
  const { id: centroId } = (await campo.cliente.from('centros').select('id').eq('codigo', 'VER').single()).data as { id: string }
  const antes = await sincronizarCatalogo(centroId, campo.cliente)
  const fila = (codigo: string) => antes.plantillas.find((p) => p.codigo === codigo)!
  const real = crearTransporteSupabase(() => campo.cliente)
  let rechazar = ''
  const motor = configurarSincronizacion({
    enLinea: () => senal,
    usarLocks: false,
    transporte: {
      ...real,
      async enviarCaptura(p) {
        if (p.id === rechazar) throw Object.assign(new Error('Dato inventado que no se aceptó'), { code: '22023' })
        return real.enviarCaptura(p)
      },
    },
  })
  const enviar = async () => {
    senal = true
    await motor.reintentarAhora()
    await motor.esperarInactivo()
    senal = false
  }

  let minuto = 0
  const nueva = (codigo: string, datos: Record<string, unknown>, lugar: Partial<CapturaLocal> = {}) => {
    const ahora = new Date(Date.now() - 3_600_000 + ++minuto * 60_000).toISOString()
    return {
      id: crypto.randomUUID() as string, tareaId: null, centroId, plantillaId: fila(codigo).id, plantillaVersion: fila(codigo).version, plantillaCodigo: codigo, fecha: HOY, areaId: null, parvadaId: null,
      datos, camposActualizadosEn: Object.fromEntries(Object.keys(datos).map((k) => [k, ahora])), fotoIds: [], capturadoEn: ahora, autorId: campo.id, ...lugar,
    } as unknown as CapturaLocal
  }
  /** Lo que la persona termina de llenar: conserva id y versión. */
  const terminar = async (id: string, mas: Record<string, unknown>) => {
    const c = (await leerCapturaLocal(id))!
    const ahora = new Date(Date.now() - 3_600_000 + ++minuto * 60_000).toISOString()
    // Se abre con sus preguntas, aunque ya bajó la versión nueva.
    const suya = plantillaPorId(await leerCatalogo(centroId), c.plantillaId)!
    expect(suya.version).toBe(c.plantillaVersion)
    expect(suya.campos.some((x) => x.etiqueta === 'Pregunta inventada')).toBe(false)
    await encolarCaptura({ ...c, datos: { ...c.datos, ...mas }, camposActualizadosEn: { ...c.camposActualizadosEn, ...Object.fromEntries(Object.keys(mas).map((k) => [k, ahora])) }, capturadoEn: ahora })
  }

  const incubadora = antes.areas.find((a) => a.tipo_area === 'incubadora')!.id
  const bitacora = { parvada: PARVADA, hembras_presentes: 410, machos_presentes: 41, mortalidad_hembras: 0, mortalidad_machos: 0 }
  const lote = nueva('R-04', { incubadora, fecha_ingreso: HOY, huevos_ingresados: 100 }, { areaId: incubadora })
  const conError = nueva('R-01', bitacora, { parvadaId: PARVADA })
  const enCola = nueva('R-08', { producto: 'Producto Prueba', tipo_movimiento: 'entrada', cantidad: 3, unidad: 'kg', cantidad_kg: 3 })
  const aMedias = nueva('R-10', { area: incubadora, tipo: 'equipo' }, { areaId: incubadora })

  // El lote ya llegó y sigue abierto; la bitácora se rechazó.
  rechazar = conError.id
  await encolarCaptura(lote)
  await encolarCaptura(conError)
  await enviar()
  expect([(await leerCapturaLocal(lote.id))?.estado, (await leerCapturaLocal(conError.id))?.estado]).toEqual(['enviada', 'error'])
  // Sin señal: una completa espera en la cola y otra se queda a medias.
  await encolarCaptura(enCola)
  await guardarBorrador({ ...aMedias, estado: 'borrador' })

  await publicar(admin.cliente, fila('R-04'), 'Carga', false)
  await publicar(admin.cliente, fila('R-01'), 'Observaciones', true)
  await publicar(admin.cliente, fila('R-08'), (fila('R-08').campos[0] as unknown as Campo).paso!, false)
  await publicar(admin.cliente, fila('R-10'), 'Limpieza', true)
  const despues = await sincronizarCatalogo(centroId, campo.cliente)
  const centro = despues.centro!
  for (const codigo of ['R-04', 'R-01', 'R-08', 'R-10']) {
    // Hoy todavía se empieza con la de siempre; mañana, con la nueva.
    expect(buscarPlantilla(despues, centro, codigo, HOY)?.id).toBe(fila(codigo).id)
    expect(buscarPlantilla(despues, centro, codigo, sumarDiasFecha(HOY, 1))?.version).toBeGreaterThan(100)
  }

  rechazar = ''
  await terminar(conError.id, { mortalidad_hembras: 1 })
  await terminar(aMedias.id, { observaciones: 'Terminada después (inventado)' })
  await terminar(lote.id, { descartados: 4 })
  await enviar()
  await enviar()

  for (const c of [lote, conError, enCola, aMedias]) {
    const local = await leerCapturaLocal(c.id)
    expect(local?.estado, `${c.plantillaCodigo}: ${local?.ultimoError}`).toBe('enviada')
    const { rows } = await base.db.query(`select plantilla_id, plantilla_version as version from public.capturas where id = $1`, [c.id])
    expect(rows, c.plantillaCodigo).toEqual([{ plantilla_id: c.plantillaId, version: c.plantillaVersion }])
  }
  const { rows } = await base.db.query(`select datos ->> 'mortalidad_hembras' as m from public.capturas where id = $1`, [conError.id])
  expect(rows).toEqual([{ m: '1' }])
}, 60_000)
