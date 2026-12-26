import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TEMAS_AYUDA, temasPara } from '../src/features/ayuda/temas'
import { db } from '../src/lib/offline/db'
import { detenerSincronizacion, obtenerMotor } from '../src/lib/offline/sincronizar'
import { leerMemoria } from '../src/lib/recorrido/memoria'
import { PREFIJO_PERFIL } from '../src/lib/supabase/sesion'
import { ERROR_SIN_SENAL, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { medirAnclas } from './apoyo/medirAnclas'
import { montarApp } from './apoyo/montar'

/* Ayuda: repetir el recorrido y dudas por pantalla, en Centros y en Mando. Datos INVENTADOS. */

const CENTRO = { id: '00000000-0000-4000-8000-0000000000a1', codigo: 'CDMX', nombre: 'Prueba Uno', activo: true }
const DE_CENTRO = ['responsable_centro', 'campo', 'logistica', 'formacion']

function preparar(rol: string, vistos: unknown[] = []) {
  return crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: {
      membresias: [membresia(rol, DE_CENTRO.includes(rol) ? CENTRO.id : null)],
      centros: [CENTRO],
      recorridos_vistos: vistos,
    },
  })
}

function abrir(rol: string, ruta: string) {
  return { ...montarApp(preparar(rol).comoSupabase, ruta), user: userEvent.setup() }
}

function fijarEnLinea(valor: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => valor })
}

const enAyuda = () => screen.findByRole('heading', { level: 1, name: 'Ayuda' })
const duda = (name: string | RegExp) => screen.getByRole('button', { name })
const respuestaDe = (id: string) => TEMAS_AYUDA.find((t) => t.id === id)!.respuesta

beforeEach(async () => {
  localStorage.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
})

afterEach(async () => {
  detenerSincronizacion()
  await obtenerMotor().esperarInactivo()
  fijarEnLinea(true)
})

describe('Cómo se llega', () => {
  it('Más lleva a Ayuda', async () => {
    const { user } = abrir('campo', '/centros/mas')
    const seccion = await screen.findByRole('region', { name: 'Ayuda' })
    await user.click(within(seccion).getByRole('link', { name: /^Ayuda/ }))
    expect(await enAyuda()).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Más' })).toBeInTheDocument()
  })

  it.each(['direccion', 'mvz', 'compras'])('el menú del Mando lleva a Ayuda con cualquier rol (%s)', async (rol) => {
    const { user } = abrir(rol, '/mando/indicadores')
    await user.click(await screen.findByRole('link', { name: 'Ayuda' }))
    expect(await enAyuda()).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ayuda', current: 'page' })).toBeInTheDocument()
  })
})

describe('Qué trae', () => {
  it.each([
    ['campo', '/centros/ayuda'],
    ['direccion', '/mando/ayuda'],
  ])('Ayuda abre sin señal (%s)', async (rol, ruta) => {
    fijarEnLinea(false)
    localStorage.setItem(
      PREFIJO_PERFIL + UID_PRUEBA,
      JSON.stringify({ persona: null, membresias: [membresia(rol, rol === 'campo' ? CENTRO.id : null)], centros: [CENTRO] }),
    )
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), errorConsultas: ERROR_SIN_SENAL })
    montarApp(comoSupabase, ruta)
    expect(await screen.findByRole('button', { name: 'Repetir recorrido' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Dudas por pantalla' })).getAllByRole('button').length).toBeGreaterThan(3)
  })

  it('solo trae dudas que le tocan a la persona', async () => {
    const { unmount } = abrir('compras', '/mando/ayuda')
    await enAyuda()
    expect(duda('¿Qué significa el estado de cada centro?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /trentera del mes/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /atiendo una alerta/ })).toBeNull()
    // Entra a Administración, pero no ve cuentas.
    expect(screen.queryByRole('button', { name: '¿Quién puede crear cuentas?' })).toBeNull()
    expect(duda('¿Qué es un nombre por ligar?')).toBeInTheDocument()
    unmount()

    abrir('campo', '/centros/ayuda')
    await enAyuda()
    // Nada de Mando.
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Hoy', 'Avisos', 'Capturar', 'Inventario', 'Pendientes del centro', 'Informe semanal', 'Por enviar', 'Tu cuenta'])
    // Quien no cuenta la bodega no ve sus dudas; quien no ve Productos, tampoco.
    expect(temasPara('centros', ['formacion']).map((t) => t.pantalla)).not.toContain('Inventario')
    expect(duda('¿Cómo aviso que falta algo?')).toBeInTheDocument()
    expect(temasPara('centros', ['formacion']).map((t) => t.pantalla)).not.toContain('Pendientes del centro')
    // Quien administra la app ve los pendientes de la red, pero no los cambia.
    expect(temasPara('mando', ['admin_app']).map((t) => t.id)).toContain('pendientes-dias')
    expect(temasPara('mando', ['admin_app']).map((t) => t.id)).not.toContain('pendientes-atender')
    expect(temasPara('mando', ['comercial']).map((t) => t.pantalla)).not.toContain('Pendientes')
    // Quien no firma el informe no ve cuándo se firma.
    expect(temasPara('centros', ['campo']).map((t) => t.id)).not.toContain('informe-firmar-tarde')
    expect(temasPara('mando', ['mvz']).map((t) => t.id)).not.toContain('administracion-productos')
    expect(temasPara('centros', ['campo']).filter((t) => t.espacio !== 'centros')).toEqual([])
  })

  it('una duda se abre y se cierra, también con teclado', async () => {
    const { user } = abrir('campo', '/centros/ayuda')
    await enAyuda()
    const huevos = duda('¿Qué significa cada huevo?')
    const rutina = duda('No me aparece una rutina')
    expect(huevos).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(respuestaDe('hoy-huevos'))).toBeNull()
    await user.click(huevos)
    expect(huevos).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(respuestaDe('hoy-huevos'))).toBeInTheDocument()

    // Una abierta a la vez.
    rutina.focus()
    await user.keyboard('{Enter}')
    expect(rutina).toHaveAttribute('aria-expanded', 'true')
    expect(huevos).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(respuestaDe('hoy-huevos'))).toBeNull()
    await user.keyboard(' ')
    expect(rutina).toHaveAttribute('aria-expanded', 'false')
    expect(rutina).toHaveFocus()
  })

  it.each([
    ['campo', '/centros/ayuda'],
    ['direccion', '/mando/ayuda'],
  ])('un solo h1 y un solo botón amarillo (%s)', async (rol, ruta) => {
    abrir(rol, ruta)
    await enAyuda()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const amarillos = [...document.querySelectorAll('main .bg-yema')]
    expect(amarillos.map((b) => b.textContent)).toEqual(['Repetir recorrido'])
  })

  it.each([
    ['campo', '/centros/ayuda'],
    ['direccion', '/mando/ayuda'],
  ])('Ayuda trae cómo instalar la app (%s)', async (rol, ruta) => {
    abrir(rol, ruta)
    const seccion = await screen.findByRole('region', { name: 'Instalar la app' })
    expect(within(seccion).getAllByRole('listitem')).toHaveLength(3)
  })

  it('la ayuda de Red nombra los estados que Red escribe', () => {
    const respuesta = respuestaDe('red-estados')
    for (const estado of ['críticas', 'aviso', 'Atención', 'Al día', 'Por arrancar', 'Sin acceso a rutinas']) {
      expect(respuesta).toContain(estado)
    }
    expect(respuesta).not.toContain('Crítico')
  })

  it('cada duda tiene su propia clave, y ninguna queda vacía', () => {
    expect(new Set(TEMAS_AYUDA.map((t) => t.id)).size).toBe(TEMAS_AYUDA.length)
    for (const t of TEMAS_AYUDA) expect([t.id, Boolean(t.pantalla && t.pregunta && t.respuesta)]).toEqual([t.id, true])
  })
})

describe('Repetir recorrido', () => {
  let medidas: ReturnType<typeof medirAnclas>
  beforeEach(() => {
    medidas = medirAnclas({})
  })
  afterEach(() => medidas.deshacer())

  /** Ayuda con el recorrido ya visto en la cuenta; toca «Repetir recorrido» y espera el paso 1. */
  async function repetir() {
    const falso = preparar('campo', [{ recorrido: 'centros.campo', version: 1 }])
    const app = montarApp(falso.comoSupabase, '/centros/ayuda', { recorridoSolo: true })
    await waitFor(() => expect(leerMemoria(UID_PRUEBA).vistos).toEqual({ 'centros.campo': 1 }))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Repetir recorrido' }))
    const dialogo = await screen.findByRole('dialog', { description: /^Paso 1 de 4/ })
    return { ...app, user, dialogo }
  }

  it('lo empieza aunque ya se haya visto', async () => {
    const { router } = await repetir()
    expect(router.state.location.pathname).toBe('/centros/hoy')
  })

  it('después de repetirlo y saltarlo, no sale solo', async () => {
    const { router, user, dialogo } = await repetir()
    await user.click(within(dialogo).getByRole('button', { name: 'Saltar recorrido' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(() => router.navigate('/centros/mas'))
    await screen.findByRole('heading', { level: 1, name: 'Más' })
    await act(() => router.navigate('/centros/hoy'))
    await waitFor(() => expect(document.querySelector('[data-recorrido-lista="hoy"]')).not.toBeNull())
    await act(async () => void (await new Promise((listo) => setTimeout(listo, 30))))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
