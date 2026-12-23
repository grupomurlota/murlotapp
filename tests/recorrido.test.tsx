import { act, screen, waitFor } from '@testing-library/react'
import { RECORRIDOS } from '../src/features/recorrido/pasos'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import { db } from '../src/lib/offline/db'
import { detenerSincronizacion, obtenerMotor } from '../src/lib/offline/sincronizar'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Las marcas que señala el recorrido, en las pantallas reales. Datos INVENTADOS. */

const HOY = fechaHoyMexico()
const UNO = { id: '00000000-0000-4000-8000-0000000000a1', codigo: 'CDMX', nombre: 'Prueba Uno', activo: true }
const DOS = { id: '00000000-0000-4000-8000-0000000000b2', codigo: 'VER', nombre: 'Prueba Dos', activo: true }

const APERTURA: PlantillaRutinaFila = {
  id: 't-R-19',
  codigo: 'R-19',
  version: 1,
  nombre: 'Apertura y cierre del centro',
  vigente: true,
  modulo: 'centro',
  centros: ['CDMX'],
  frecuencia: { tipo: 'diaria' },
  frecuencia_texto: null,
  por: 'centro',
  quien_captura: null,
  roles_captura: ['responsable_centro', 'campo'],
  campos: [],
  validaciones: [],
  foto: 'no',
  sop: null,
  indicador: null,
  fase: 1,
}

const ALERTA = {
  clave: 'mortalidad_diaria:p1:prueba',
  indicador: 'mortalidad_diaria',
  centro_id: UNO.id,
  parvada_id: 'p1',
  lugar: 'REP-PRUEBA-01',
  fecha: HOY,
  valor: 2,
  umbral: 1,
  severidad: 'critica',
  por_definir: false,
  roles_aviso: ['mvz'],
  estado: 'abierta',
  accion: null,
  atendida_por: null,
  atendida_en: null,
}

const ancla = (nombre: string) => document.querySelector(`[data-recorrido="${nombre}"]`)
const lista = (nombre: string) => document.querySelector(`[data-recorrido-lista="${nombre}"]`)

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

/** Lo que Hoy necesita para abrir sin señal. */
async function guardarCatalogo(plantillas = [APERTURA]) {
  await db.centros.put(UNO)
  await db.plantillas.bulkPut(plantillas)
  await db.sincronizaciones.put({ centroId: UNO.id, sincronizadoEn: new Date().toISOString(), fechaTareas: HOY })
}

function prepararHoy() {
  return crearClienteFalso({ sesion: crearSesionFalsa(), tablas: { membresias: [membresia('campo', UNO.id)], centros: [UNO] } })
}

function prepararRed({ centros = [UNO, DOS], arranques = {} as Record<string, string | null>, alertas = [] as unknown[] } = {}) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { membresias: [membresia('direccion')], centros, v_alertas: alertas },
  })
  falso.control.respuestasRpc.arranque_centros = {
    data: centros.map((c) => ({ centro_id: c.id, ve_rutinas: true, arranque: c.id in arranques ? arranques[c.id] : sumarDiasFecha(HOY, -20) })),
    error: null,
  }
  return falso
}

/** Deja una tabla sin contestar hasta que la prueba la suelta. */
function detener(control: ReturnType<typeof crearClienteFalso>['control'], tabla: string) {
  let soltar!: () => void
  control.esperas[tabla] = new Promise<void>((listo) => (soltar = listo))
  return () => act(async () => soltar())
}

beforeEach(async () => {
  localStorage.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  detenerSincronizacion()
  await obtenerMotor().esperarInactivo()
  fijarEnLinea(true)
})

describe('Marcas del recorrido', () => {
  /** Anclas de los recorridos de esa pantalla, sin repetir y sin `menu-ayuda`. */
  const anclasDe = (ruta: string) => [
    ...new Set(
      Object.values(RECORRIDOS)
        .filter((r) => r.ruta === ruta)
        .flatMap((r) => r.pasos.flatMap((p) => p.anclas)),
    ),
  ].filter((a) => a !== 'menu-ayuda')

  it('cada ancla de cada recorrido existe en la pantalla real', async () => {
    fijarEnLinea(false)
    await guardarCatalogo()
    const { unmount } = montarApp(prepararHoy().comoSupabase, '/centros/hoy')
    await screen.findByRole('link', { name: /^Capturar apertura y cierre/ })
    expect(anclasDe('/centros/hoy').filter((a) => !ancla(a))).toEqual([])
    unmount()

    fijarEnLinea(true)
    montarApp(prepararRed({ alertas: [ALERTA] }).comoSupabase, '/mando/red')
    await screen.findByRole('link', { name: 'Atender alertas' })
    expect(anclasDe('/mando/red').filter((a) => !ancla(a))).toEqual([])
  })

  it('con el primer centro sin arrancar, la trentera del mes se señala en el que sí la tiene', async () => {
    montarApp(prepararRed({ arranques: { [UNO.id]: null } }).comoSupabase, '/mando/red')
    const primero = await screen.findByRole('region', { name: 'CIIDENNA Prueba Uno' })
    const segundo = screen.getByRole('region', { name: 'CIIDENNA Prueba Dos' })
    expect(document.querySelectorAll('[data-recorrido="red-semaforo"]')).toHaveLength(1)
    expect(primero).toContainElement(ancla('red-semaforo') as HTMLElement)
    expect(document.querySelectorAll('[data-recorrido="red-trentera"]')).toHaveLength(1)
    expect(segundo).toContainElement(ancla('red-trentera') as HTMLElement)
  })
})

describe('Hoy y Red dicen cuándo ya tienen datos', () => {
  it('Hoy: no mientras descarga; sí al terminar, también sin rutinas', async () => {
    const falso = prepararHoy()
    const soltar = detener(falso.control, 'plan_semanal')
    montarApp(falso.comoSupabase, '/centros/hoy')
    expect(await screen.findByText('Descargando los datos de tu centro…')).toBeInTheDocument()
    expect(lista('hoy')).toBeNull()
    await soltar()
    expect(await screen.findByText('Hoy no tienes rutinas programadas')).toBeInTheDocument()
    expect(lista('hoy')).toContainElement(screen.getByText('Hoy no tienes rutinas programadas'))
  })

  it('Hoy: con rutinas sí, y no si falta la primera descarga', async () => {
    fijarEnLinea(false)
    const { unmount } = montarApp(prepararHoy().comoSupabase, '/centros/hoy')
    expect(await screen.findByText('Necesitas señal la primera vez')).toBeInTheDocument()
    expect(lista('hoy')).toBeNull()
    unmount()

    await guardarCatalogo()
    montarApp(prepararHoy().comoSupabase, '/centros/hoy')
    const sigue = await screen.findByRole('link', { name: /^Capturar apertura y cierre/ })
    expect(lista('hoy')).toContainElement(sigue)
  })

  it('Red: no mientras carga; sí al terminar', async () => {
    const falso = prepararRed()
    const soltar = detener(falso.control, 'v_alertas')
    montarApp(falso.comoSupabase, '/mando/red')
    expect(await screen.findByText('Cargando la red…')).toBeInTheDocument()
    expect(lista('red')).toBeNull()
    await soltar()
    await waitFor(() => expect(lista('red')).toContainElement(ancla('red-frase') as HTMLElement))
  })

  it('Red: con error no; sin centros sí', async () => {
    const falla = prepararRed()
    falla.control.respuestasRpc.arranque_centros = { data: null, error: { message: 'Falla de prueba' } }
    const { unmount } = montarApp(falla.comoSupabase, '/mando/red')
    expect(await screen.findByText('No se pudo leer la red')).toBeInTheDocument()
    expect(lista('red')).toBeNull()
    unmount()

    montarApp(prepararRed({ centros: [] }).comoSupabase, '/mando/red')
    const nota = await screen.findByText('No tienes centros a la vista')
    expect(lista('red')).toContainElement(nota)
  })
})
