import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { ESTADO_REPETIR } from '../src/features/recorrido/contexto'
import { RECORRIDOS } from '../src/features/recorrido/pasos'
import { ESPERA_CUENTA_MS } from '../src/features/recorrido/Recorrido'
import { sumarDiasFecha } from '../src/lib/dominio/fechas'
import { db } from '../src/lib/offline/db'
import { detenerSincronizacion, obtenerMotor } from '../src/lib/offline/sincronizar'
import { PREFIJO_RECORRIDO, guardarPaso, leerMemoria, marcarVisto } from '../src/lib/recorrido/memoria'
import { idTarea } from '../src/lib/routines/tareas'
import { CLAVE_SESION } from '../src/lib/supabase/cliente'
import { PREFIJO_PERFIL } from '../src/lib/supabase/sesion'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../src/lib/supabase/tipos'
import { ERROR_SIN_SENAL, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { medirAnclas } from './apoyo/medirAnclas'
import { montarApp } from './apoyo/montar'

/* El recorrido inicial sobre las pantallas reales, y las marcas que señala. Datos INVENTADOS. */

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

function prepararRed({ rol = 'direccion', centros = [UNO, DOS], arranques = {} as Record<string, string | null>, alertas = [] as unknown[] } = {}) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { membresias: [membresia(rol)], centros, v_alertas: alertas },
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

describe('Recorrido inicial', () => {
  const CAMPO = 'centros.campo'
  let medidas: ReturnType<typeof medirAnclas>
  /** Cambia las medidas; las anteriores se deshacen. */
  const medir = (...datos: Parameters<typeof medirAnclas>) => {
    medidas.deshacer()
    medidas = medirAnclas(...datos)
  }

  beforeEach(() => {
    medidas = medirAnclas({})
  })
  afterEach(() => {
    medidas.deshacer()
    vi.useRealTimers()
  })

  const SOLO = { recorridoSolo: true }
  const VISTO = [{ recorrido: CAMPO, version: 1 }]
  const reposo = () => act(async () => void (await new Promise((listo) => setTimeout(listo, 30))))
  const dialogo = () => screen.queryByRole('dialog')
  const enPaso = (texto: string) => screen.findByRole('dialog', { description: new RegExp(`^${texto}`) })
  const boton = (name: string) => within(screen.getByRole('dialog')).getByRole('button', { name })
  const resalta = () => document.querySelector('[data-resalta]')?.getAttribute('data-resalta')
  const hueco = () => document.querySelector('[data-hueco]') as HTMLElement
  const subidos = (control: ReturnType<typeof crearClienteFalso>['control']) =>
    control.escritos.filter((e) => e.tabla === 'recorridos_vistos').flatMap((e) => e.filas)

  /** Con señal y un catálogo en la base. */
  function preparar({ rol = 'campo', uid = UID_PRUEBA, plantillas = [APERTURA] as unknown[], vistos = [] as unknown[] } = {}) {
    return crearClienteFalso({
      sesion: crearSesionFalsa({ uid }),
      tablas: {
        membresias: [membresia(rol, UNO.id, uid)],
        centros: [UNO],
        plantillas_rutina: plantillas,
        recorridos_vistos: vistos,
      },
    })
  }

  async function abrirHoy(opciones: Parameters<typeof preparar>[0] = {}) {
    const falso = preparar(opciones)
    const app = montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
    await screen.findByRole('dialog')
    return { ...falso, ...app, user: userEvent.setup() }
  }

  /** Hoy ya tiene datos y la cuenta ya contestó: si fuera a empezar, ya habría empezado. */
  async function yaDecidido(cliente: ReturnType<typeof crearClienteFalso>['cliente']) {
    await waitFor(() => expect(lista('hoy')).not.toBeNull())
    await waitFor(() => expect(cliente.from).toHaveBeenCalledWith('recorridos_vistos'))
    await reposo()
  }

  async function cambiarSenal(valor: boolean) {
    fijarEnLinea(valor)
    await act(async () => void window.dispatchEvent(new Event(valor ? 'online' : 'offline')))
  }

  /** Al volver a la app se revisa el estado de la cuenta. */
  async function cuentaQueda(control: ReturnType<typeof crearClienteFalso>['control'], estado: string) {
    control.estadoAcceso = estado
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
  }

  describe('Empezar', () => {
    it('empieza solo en Hoy la primera vez, cuando ya hay datos', async () => {
      await abrirHoy()
      expect(await enPaso('Paso 1 de 4')).toHaveAccessibleName('Esta es tu trentera')
      expect(resalta()).toBe('hoy-trentera')
    })

    it('mientras Hoy lee lo guardado no empieza; al terminar de leer, empieza', async () => {
      const falso = preparar()
      const soltar = detener(falso.control, 'plan_semanal')
      montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
      await screen.findByText('Descargando los datos de tu centro…')
      await waitFor(() => expect(falso.cliente.from).toHaveBeenCalledWith('recorridos_vistos'))
      await reposo()
      expect(dialogo()).toBeNull()
      await soltar()
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })

    it('con un cliente inyectado no empieza solo; con «Repetir recorrido» sí', async () => {
      const falso = preparar()
      const { router } = montarApp(falso.comoSupabase, '/centros/hoy')
      await yaDecidido(falso.cliente)
      expect(dialogo()).toBeNull()
      await act(() => router.navigate('/centros/hoy', { state: ESTADO_REPETIR }))
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
      // Al recargar o volver atrás no se repite otra vez.
      expect(router.state.location.state).toBeNull()
    })

    it('si la cuenta dice que ya lo vio, no empieza; con la cuenta sin ese renglón, sí', async () => {
      const falso = preparar({ vistos: VISTO })
      const { unmount } = montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
      await yaDecidido(falso.cliente)
      expect(dialogo()).toBeNull()
      unmount()

      localStorage.clear()
      await abrirHoy({ vistos: [{ recorrido: 'mando.direccion', version: 1 }] })
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })

    it('sin señal empieza con lo que sabe el celular y lo sube al volver la señal', async () => {
      fijarEnLinea(false)
      await guardarCatalogo()
      const { control, user } = await abrirHoy()
      await user.click(boton('Saltar recorrido'))
      expect(dialogo()).toBeNull()
      expect(subidos(control)).toEqual([])
      await cambiarSenal(true)
      await waitFor(() => expect(subidos(control)).toEqual([{ persona_id: UID_PRUEBA, recorrido: CAMPO, version: 1 }]))
    })

    it('si la cuenta tarda en contestar, no empieza antes de 4 segundos y sí después', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const falso = preparar()
      falso.control.esperas.recorridos_vistos = new Promise(() => {})
      montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
      // Los relojes avanzan solo aquí: de a 1 ms mientras Hoy lee sus datos.
      let ms = 0
      const pasan = (cuantos: number) =>
        act(async () => {
          ms += cuantos
          vi.advanceTimersByTime(cuantos)
          await new Promise((listo) => setImmediate(listo))
        })
      while (lista('hoy') === null && ms < ESPERA_CUENTA_MS / 2) await pasan(1)
      expect(lista('hoy')).not.toBeNull()
      const antes = ms
      await pasan(ESPERA_CUENTA_MS - 1 - ms)
      expect(dialogo()).toBeNull()
      await pasan(antes + 1)
      expect(dialogo()).not.toBeNull()
    })

    it('si la persona ya tocó la pantalla mientras esperaba, no empieza en esa visita; al volver a Hoy, sí', async () => {
      const falso = preparar()
      const soltar = detener(falso.control, 'recorridos_vistos')
      const { router } = montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
      await yaDecidido(falso.cliente)
      fireEvent.touchStart(document.body)
      await soltar()
      await reposo()
      expect(dialogo()).toBeNull()

      await act(() => router.navigate('/centros/mas'))
      await screen.findByRole('heading', { name: 'Más' })
      await act(() => router.navigate(-1))
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })

    it.each([
      [1, false],
      [2, true],
    ])('si la cuenta contesta que ya lo vio con el recorrido en el paso %i, ¿se queda? %s', async (paso, seQueda) => {
      fijarEnLinea(false)
      await guardarCatalogo()
      const { user } = await abrirHoy({ vistos: VISTO })
      if (paso === 2) await user.click(boton('Siguiente'))
      await enPaso(`Paso ${paso} de 4`)
      await cambiarSenal(true)
      await waitFor(() => expect(leerMemoria(UID_PRUEBA).vistos).toEqual({ [CAMPO]: 1 }))
      await reposo()
      expect(dialogo() !== null).toBe(seQueda)
      expect(leerMemoria(UID_PRUEBA).enCurso?.paso).toBe(seQueda ? 1 : undefined)
    })

    it('si lo pidió la persona, sigue abierto cuando la cuenta contesta que ya lo vio', async () => {
      const falso = preparar({ vistos: VISTO })
      const soltar = detener(falso.control, 'recorridos_vistos')
      const { router } = montarApp(falso.comoSupabase, '/centros/hoy')
      await yaDecidido(falso.cliente)
      await act(() => router.navigate('/centros/hoy', { state: ESTADO_REPETIR }))
      await enPaso('Paso 1 de 4')
      await soltar()
      await waitFor(() => expect(leerMemoria(UID_PRUEBA).vistos).toEqual({ [CAMPO]: 1 }))
      await reposo()
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })

    it('si ya lo había visto en este celular y lo repite, al recargar en el paso 1 sigue abierto', async () => {
      marcarVisto(UID_PRUEBA, CAMPO, 1)
      guardarPaso(UID_PRUEBA, CAMPO, 1, 0)
      await abrirHoy({ vistos: VISTO })
      // La cuenta ya contestó: no queda nada por subir.
      await waitFor(() => expect(leerMemoria(UID_PRUEBA).porSubir).toEqual([]))
      await reposo()
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })

    it('no aparece en una captura; al volver a Hoy, sí', async () => {
      const falso = preparar()
      fijarEnLinea(false)
      await guardarCatalogo()
      const { router } = montarApp(falso.comoSupabase, `/centros/capturar/${idTarea(UNO.id, 'R-19', HOY)}`, SOLO)
      await screen.findByRole('heading', { name: /Apertura y cierre/ })
      await reposo()
      expect(dialogo()).toBeNull()
      await act(() => router.navigate('/centros/hoy'))
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })

    it('con la cuenta en pausa no empieza; al quedar activa, sí', async () => {
      const falso = preparar()
      const soltar = detener(falso.control, 'recorridos_vistos')
      montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
      await yaDecidido(falso.cliente)
      await cuentaQueda(falso.control, 'desactivada')
      await screen.findByRole('button', { name: 'Ver mi acceso' })
      await soltar()
      await reposo()
      expect(dialogo()).toBeNull()
      await cuentaQueda(falso.control, 'activa')
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
    })
  })

  describe('Preguntar a la cuenta', () => {
    const consultas = (cliente: ReturnType<typeof crearClienteFalso>['cliente']) =>
      cliente.from.mock.calls.filter(([tabla]) => tabla === 'recorridos_vistos').length

    it('en pausa no pregunta, aunque vuelva la señal; al quedar activa, sí', async () => {
      const { cliente, control } = await abrirHoy()
      await cuentaQueda(control, 'desactivada')
      await screen.findByRole('button', { name: 'Ver mi acceso' })
      const antes = consultas(cliente)
      await cambiarSenal(false)
      await cambiarSenal(true)
      await reposo()
      expect(consultas(cliente)).toBe(antes)
      await cuentaQueda(control, 'activa')
      await waitFor(() => expect(consultas(cliente)).toBe(antes + 1))
    })

    it('con la sesión sin renovar no pregunta; al renovarse, sí', async () => {
      await guardarCatalogo()
      const sesion = crearSesionFalsa()
      localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion))
      localStorage.setItem(
        PREFIJO_PERFIL + UID_PRUEBA,
        JSON.stringify({ persona: null, membresias: [membresia('campo', UNO.id)], centros: [UNO] }),
      )
      const falso = crearClienteFalso({
        errorGetSession: ERROR_SIN_SENAL,
        tablas: { membresias: [membresia('campo', UNO.id)], centros: [UNO], plantillas_rutina: [APERTURA] },
      })
      montarApp(falso.comoSupabase, '/centros/hoy', SOLO)
      await waitFor(() => expect(lista('hoy')).not.toBeNull())
      await reposo()
      expect(consultas(falso.cliente)).toBe(0)
      await act(async () => falso.emitir('TOKEN_REFRESHED', sesion))
      await waitFor(() => expect(consultas(falso.cliente)).toBe(1))
    })
  })

  describe('Recorrer', () => {
    it('Siguiente, Atrás y Terminar recorren los pasos y no vuelve a salir', async () => {
      const { control, user, unmount } = await abrirHoy()
      await user.click(boton('Siguiente'))
      await enPaso('Paso 2 de 4')
      await user.click(boton('Atrás'))
      await enPaso('Paso 1 de 4')
      for (const paso of [2, 3, 4]) {
        await user.click(boton('Siguiente'))
        await enPaso(`Paso ${paso} de 4`)
      }
      await user.click(boton('Terminar'))
      expect(dialogo()).toBeNull()
      expect(document.getElementById('contenido')).toHaveFocus()
      await waitFor(() => expect(subidos(control)).toEqual([{ persona_id: UID_PRUEBA, recorrido: CAMPO, version: 1 }]))
      unmount()

      const otraVez = preparar()
      montarApp(otraVez.comoSupabase, '/centros/hoy', SOLO)
      await yaDecidido(otraVez.cliente)
      expect(dialogo()).toBeNull()
    })

    it.each(['Saltar recorrido', 'Escape'])('%s lo cierra y lo recuerda', async (como) => {
      const { user } = await abrirHoy()
      if (como === 'Escape') await user.keyboard('{Escape}')
      else await user.click(boton(como))
      await reposo()
      expect(dialogo()).toBeNull()
      expect(leerMemoria(UID_PRUEBA)).toMatchObject({ vistos: { [CAMPO]: 1 }, enCurso: null })
    })

    it('si el celular no deja guardar, se cierra y no vuelve a salir solo', async () => {
      const guardar = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Bloqueado (prueba)', 'QuotaExceededError')
      })
      try {
        const { user } = await abrirHoy()
        await user.click(boton('Siguiente'))
        await enPaso('Paso 2 de 4')
        await user.click(boton('Saltar recorrido'))
        await reposo()
        expect(dialogo()).toBeNull()
      } finally {
        guardar.mockRestore()
      }
    })

    it('al recargar sigue en el mismo paso', async () => {
      const { user, unmount } = await abrirHoy()
      await user.click(boton('Siguiente'))
      await user.click(boton('Siguiente'))
      await enPaso('Paso 3 de 4')
      unmount()
      await abrirHoy()
      expect(await enPaso('Paso 3 de 4')).toHaveAccessibleName('Algunas rutinas piden foto')
    })

    it('un paso guardado que ya no existe se descarta y Hoy abre', async () => {
      guardarPaso(UID_PRUEBA, CAMPO, 1, 9)
      await abrirHoy()
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
      expect(lista('hoy')).not.toBeNull()
    })

    it('lo visto es de cada persona', async () => {
      const { user, unmount } = await abrirHoy()
      await user.click(boton('Saltar recorrido'))
      expect(dialogo()).toBeNull()
      unmount()
      const otra = '00000000-0000-4000-8000-000000000002'
      await abrirHoy({ uid: otra })
      expect(await enPaso('Paso 1 de 4')).toBeInTheDocument()
      expect(localStorage.getItem(PREFIJO_RECORRIDO + otra)).not.toBeNull()
    })

    it('sin rutinas hoy, cada paso dice lo que sí hay y se puede seguir', async () => {
      const { user } = await abrirHoy({ plantillas: [] })
      const primero = await enPaso('Paso 1 de 4')
      expect(primero).toHaveAccessibleName('Tu trentera')
      expect(primero).toHaveTextContent('Cuando tengas rutinas')
      expect(resalta()).toBe('')
      expect(hueco()).toBeNull()
      await user.click(boton('Siguiente'))
      expect(await enPaso('Paso 2 de 4')).not.toHaveTextContent(/este botón/i)
      expect(resalta()).toBe('')
    })
  })

  describe('Lo señalado', () => {
    it('tocar lo señalado avanza y no abre la captura', async () => {
      const { user, router } = await abrirHoy()
      await user.click(boton('Siguiente'))
      await enPaso('Paso 2 de 4')
      await user.click(hueco())
      expect(await enPaso('Paso 3 de 4')).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/centros/hoy')
    })

    it('la capa del hueco mide lo mismo que lo señalado', async () => {
      medir({ 'hoy-sigue': { top: 255, height: 56, left: 16, width: 328 } })
      const { user } = await abrirHoy()
      await user.click(boton('Siguiente'))
      await enPaso('Paso 2 de 4')
      expect(hueco()).toHaveStyle({ top: '255px', height: '56px', left: '16px', width: '328px' })
    })

    it('en cada paso acerca lo señalado, sin animación', async () => {
      const { user } = await abrirHoy()
      await enPaso('Paso 1 de 4')
      expect(medidas.desplazo).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' })
      medidas.desplazo.mockClear()
      await user.click(boton('Siguiente'))
      await enPaso('Paso 2 de 4')
      expect(medidas.desplazo).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' })
    })

    it('si la página se desplaza, el hueco sigue a lo señalado', async () => {
      const mapa = { 'hoy-trentera': { top: 137, height: 115 } }
      medir(mapa)
      await abrirHoy()
      await enPaso('Paso 1 de 4')
      expect(hueco()).toHaveStyle({ top: '137px' })
      mapa['hoy-trentera'] = { top: 90, height: 115 }
      fireEvent.scroll(window)
      expect(hueco()).toHaveStyle({ top: '90px' })
    })

    it('si lo señalado es el botón amarillo de la pantalla, el de la tarjeta no es amarillo', async () => {
      const { user } = await abrirHoy()
      expect((await enPaso('Paso 1 de 4')).querySelectorAll('.bg-yema')).toHaveLength(1)
      await user.click(boton('Siguiente'))
      expect((await enPaso('Paso 2 de 4')).querySelectorAll('.bg-yema')).toHaveLength(0)
    })

    it('la tarjeta va abajo si lo señalado está arriba, y arriba si está abajo', async () => {
      medir({ 'hoy-trentera': { top: 137, height: 115 }, 'pestana-mas': { top: 676, height: 64 } })
      const { unmount } = await abrirHoy()
      expect(await enPaso('Paso 1 de 4')).toHaveAttribute('data-lugar', 'abajo')
      unmount()

      guardarPaso(UID_PRUEBA, 'centros.responsable', 1, 4)
      await abrirHoy({ rol: 'responsable_centro' })
      expect(await enPaso('Paso 5 de 5')).toHaveAttribute('data-lugar', 'arriba')
      expect(resalta()).toBe('pestana-mas')
    })

    it('si no cabe, sube lo señalado bajo la barra y limita el alto de la tarjeta', async () => {
      medir({ 'hoy-trentera': { top: 137, height: 115 } }, { innerHeight: 560 })
      await abrirHoy()
      const tarjeta = await enPaso('Paso 1 de 4')
      expect(medidas.desplazo).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })
      expect(tarjeta).toHaveAttribute('data-lugar', 'abajo')
      expect(tarjeta).toHaveStyle({ maxHeight: '284px' })
      expect(resalta()).toBe('hoy-trentera')
    })

    it('si no queda lugar, sale al centro con el texto que no señala; al girar el celular vuelve a señalar', async () => {
      medir({ 'hoy-sigue': { top: 100, height: 180 } }, { innerHeight: 360 })
      guardarPaso(UID_PRUEBA, CAMPO, 1, 1)
      await abrirHoy()
      const tarjeta = await enPaso('Paso 2 de 4')
      expect(tarjeta).toHaveAttribute('data-lugar', 'centro')
      expect(tarjeta).not.toHaveTextContent(/este botón/i)
      expect(tarjeta.querySelectorAll('.bg-yema')).toHaveLength(1)
      expect(hueco()).toBeNull()

      window.innerHeight = 740
      act(() => void window.dispatchEvent(new Event('resize')))
      expect(tarjeta).toHaveAttribute('data-lugar', 'abajo')
      expect(tarjeta).toHaveTextContent(/este botón/i)
      expect(hueco()).not.toBeNull()
    })
  })

  describe('Lector de pantalla y teclado', () => {
    it('cada paso es un diálogo nuevo que recibe el foco y se describe con «Paso N de M»', async () => {
      const { user } = await abrirHoy()
      const primero = await enPaso('Paso 1 de 4')
      expect(primero).toHaveFocus()
      await user.click(boton('Siguiente'))
      const segundo = await enPaso('Paso 2 de 4')
      expect(segundo).not.toBe(primero)
      expect(segundo).toHaveFocus()
    })

    it('mientras está abierto lo demás queda inerte, y al cerrar deja de estarlo', async () => {
      const { user } = await abrirHoy()
      const partes = [
        document.getElementById('contenido'),
        document.querySelector('nav[aria-label="Secciones de Centros"]'),
        ancla('barra')?.closest('.sticky'),
      ]
      for (const parte of partes) expect(parte).toHaveAttribute('inert')
      expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()
      await user.click(boton('Saltar recorrido'))
      for (const parte of partes) expect(parte).not.toHaveAttribute('inert')
      expect(document.querySelector('[inert]')).toBeNull()
    })

    it('si la cuenta entra en pausa con el recorrido abierto, se quita y deja usar «Acceso en pausa»; al quedar activa sigue en el mismo paso', async () => {
      const { control, user, router } = await abrirHoy()
      await user.click(boton('Siguiente'))
      await enPaso('Paso 2 de 4')
      await cuentaQueda(control, 'desactivada')
      await screen.findByRole('button', { name: 'Ver mi acceso' })
      expect(dialogo()).toBeNull()
      expect(document.querySelector('[inert]')).toBeNull()

      await cuentaQueda(control, 'activa')
      await enPaso('Paso 2 de 4')

      await cuentaQueda(control, 'desactivada')
      await user.click(await screen.findByRole('button', { name: 'Ver mi acceso' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/sin-acceso'))
    })
  })

  it('en Mando empieza en Red; en el celular los pasos del menú señalan «Menú» y lo dicen', async () => {
    medir({ 'menu-alertas': null, 'menu-indicadores': null, 'menu-administracion': null })
    montarApp(prepararRed().comoSupabase, '/mando/red', SOLO)
    const user = userEvent.setup()
    expect(await enPaso('Paso 1 de 5')).toHaveAccessibleName('Cómo va cada centro')
    for (const paso of [2, 3, 4]) {
      await user.click(boton('Siguiente'))
      await enPaso(`Paso ${paso} de 5`)
    }
    expect(resalta()).toBe('menu-boton')
    expect(await enPaso('Paso 4 de 5')).toHaveTextContent('Toca «Menú»')
  })

  describe.each(['con los botones', 'tocando lo señalado'])('De principio a fin, %s', (como) => {
    it.each([
      ['centros.responsable', 'responsable_centro'],
      ['centros.campo', 'campo'],
      ['centros.logistica', 'logistica'],
      ['centros.formacion', 'formacion'],
      ['mando.direccion', 'direccion'],
      ['mando.mvz', 'mvz'],
      ['mando.red', 'compras'],
    ])('el recorrido de %s termina sin dejar registros en el celular', async (clave, rol) => {
      const def = RECORRIDOS[clave]!
      const enCentros = def.espacio === 'centros'
      // Con rutinas para todos y una alerta abierta: cada paso tiene qué señalar.
      const paraTodos = { ...APERTURA, roles_captura: ['responsable_centro', 'campo', 'logistica', 'formacion'] }
      const { comoSupabase, cliente, control } = enCentros
        ? preparar({ rol, plantillas: [paraTodos] })
        : prepararRed({ rol, alertas: [ALERTA] })
      const { router } = montarApp(comoSupabase, def.ruta, SOLO)
      const user = userEvent.setup()

      const total = def.pasos.length
      for (const [i, paso] of def.pasos.entries()) {
        await enPaso(`Paso ${i + 1} de ${total}`)
        expect(hueco() !== null).toBe(paso.anclas.length > 0)
        const principal = boton(i + 1 < total ? 'Siguiente' : 'Terminar')
        await user.click(como === 'tocando lo señalado' && hueco() ? hueco() : principal)
        expect(router.state.location.pathname).toBe(def.ruta)
      }
      expect(dialogo()).toBeNull()
      await waitFor(() => expect(subidos(control)).toEqual([{ persona_id: UID_PRUEBA, recorrido: clave, version: def.version }]))
      await obtenerMotor().esperarInactivo()

      expect(await Promise.all([db.capturas, db.fotos, db.cola].map((t) => t.count()))).toEqual([0, 0, 0])
      expect(control.escritos.map((e) => e.tabla)).toEqual(['recorridos_vistos'])
      expect(cliente.rpc.mock.calls.map(([nombre]) => nombre)).not.toContain('enviar_captura')
      expect(router.state.location.pathname).toBe(def.ruta)
    })
  })
})
