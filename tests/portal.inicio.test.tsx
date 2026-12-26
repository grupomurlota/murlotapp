import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { claveReporte } from '../src/features/portal/borradorReporte'
import { recorridoPortal } from '../src/features/recorrido/pasos'
import { esSoloCliente, rutaInicio } from '../src/lib/supabase/roles'
import { PREFIJO_PORTAL } from '../src/lib/supabase/sesion'
import type { TipoCliente } from '../src/lib/supabase/tipos'
import { crearCachesFalsas } from './apoyo/cachesFalsas'
import { ERROR_SIN_SENAL, UID_PRUEBA, crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

/* Portal de clientes: quién entra, el aviso de privacidad, Mi granja y Cuenta. Datos INVENTADOS. */

const GRANJA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_admin' }
const SOCIA = { id: '00000000-0000-4000-8000-0000000000c2', nombre: 'Socia Inventada', tipo: 'socio_ciidenna', rol: 'cliente_usuario' }
const AVISO = { version: 1, texto: 'Primer párrafo inventado.\n\nÚltimo párrafo inventado.' }
const abierto = { estado: 'abierto', organizaciones: [GRANJA], suyas: [GRANJA.id], aviso: AVISO }
const porAceptar = { ...abierto, estado: 'aviso' }
const cerrado = { estado: 'cerrado', organizaciones: [], suyas: [GRANJA.id], aviso: null }
const DATOS_GRANJA = {
  id: 'g1',
  nombre: 'Los Mezquites',
  paquete: 'autoconsumo',
  aves_entregadas: 30,
  fecha_entrega: '2026-10-05',
  semanas_edad: 22,
  centro: 'Centro Prueba',
  municipio: 'Municipio Prueba',
  estado: 'Estado Prueba',
  proximas_vacunas: null,
  seguimientos: [{ tipo: 'visita', fecha: '2026-11-10', modalidad: 'presencial', tema: 'Ventilación', recomendaciones: 'Abrir las cortinas por la mañana.' }],
}
const bien = (data: unknown) => ({ data, error: null })

function montar({ inicio = abierto as unknown, ruta = '/portal', roles = ['cliente_admin'], granjas = [DATOS_GRANJA] as unknown, casos = [] as unknown, estadoAcceso = 'activa' } = {}) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    estadoAcceso,
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: roles.map((r) => membresia(r)) },
  })
  falso.control.respuestasRpc.portal_inicio = bien(inicio)
  falso.control.respuestasRpc.portal_mi_granja = bien(granjas)
  falso.control.respuestasRpc.portal_mi_centro = bien({ centros: [] })
  falso.control.respuestasRpc.portal_mis_pedidos = bien({ pedidos: [], proximas: [], entregas: [] })
  falso.control.respuestasRpc.portal_mi_programa = bien([])
  falso.control.respuestasRpc.portal_incidencias = bien(casos)
  const { router, ...app } = montarApp(falso.comoSupabase, ruta)
  return { ...falso, ...app, router, ruta: () => router.state.location.pathname, user: userEvent.setup() }
}

const guardado = () => localStorage.getItem(PREFIJO_PORTAL + UID_PRUEBA)
const volverALaApp = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))

beforeEach(() => localStorage.clear())

describe('Quién entra al portal', () => {
  it('un rol interno gana sobre el de cliente', () => {
    expect(esSoloCliente(['cliente_usuario'])).toBe(true)
    expect(esSoloCliente(['cliente_admin', 'campo'])).toBe(false)
    expect(esSoloCliente([])).toBe(false)
    expect(rutaInicio(['cliente_admin'])).toBe('/portal')
    expect(rutaInicio(['cliente_admin', 'campo'])).toBe('/centros/hoy')
  })

  it.each(['/mando/red', '/centros/hoy', '/sin-acceso', '/'])('un cliente que abre %s llega a /portal', async (ruta) => {
    const app = montar({ ruta })
    expect(await screen.findByRole('heading', { name: 'Mi granja', level: 1 })).toBeVisible()
    expect(app.ruta()).toBe('/portal')
  })

  it.each([
    [['direccion'], '/mando/red'],
    [['direccion', 'cliente_admin'], '/mando/red'],
  ])('%s no entra a /portal', async (roles, destino) => {
    const app = montar({ roles })
    await waitFor(() => expect(app.ruta()).toBe(destino))
    expect(app.cliente.rpc).not.toHaveBeenCalledWith('portal_inicio')
  })
})

describe('Lo que contesta portal_inicio', () => {
  it('cerrado: lo dice, y al abrirse entra', async () => {
    const { control, user } = montar({ inicio: cerrado })
    expect(await screen.findByRole('heading', { name: 'Por ahora el portal no está abierto para usted' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Revisar otra vez' }))
    expect(await screen.findByText('Por ahora sigue cerrado.')).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await user.click(screen.getByRole('button', { name: 'Revisar otra vez' }))
    expect(await screen.findByRole('heading', { name: 'Mi granja' })).toBeVisible()
  })

  it('cerrado: los textos valen también para quien ya lo usaba, y dice a dónde llamar si hay teléfono', async () => {
    const primera = montar({ inicio: { ...cerrado, contacto: { telefono: '2290000000', horario: 'De 9 a 5' } } })
    expect(await screen.findByText('Su cuenta sigue guardada.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Llamar al 229 000 0000' })).toHaveAttribute('href', 'tel:+522290000000')
    expect(document.body).not.toHaveTextContent(/todavía|ya está lista|reporte/)
    primera.unmount()
    montar({ inicio: cerrado })
    expect(await screen.findByText(/hable con su contacto en Grupo Murlota/)).toBeVisible()
    expect(screen.queryByRole('link', { name: /Llamar/ })).toBeNull()
  })

  it('aviso: muestra el texto completo y «Acepto» manda esa versión', async () => {
    const { control, cliente, user } = montar({ inicio: porAceptar })
    expect(await screen.findByText(/Primer párrafo inventado\.[\s\S]*Último párrafo inventado\./)).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await user.click(screen.getByRole('button', { name: 'Acepto' }))
    expect(await screen.findByRole('heading', { name: 'Mi granja' })).toBeVisible()
    expect(cliente.rpc).toHaveBeenCalledWith('portal_aceptar_aviso', { p_version: 1 })
  })

  it.each([null, { version: 1, texto: ' ' }])('sin el texto del aviso no aparece «Acepto»', async (aviso) => {
    montar({ inicio: { ...porAceptar, aviso } })
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos mostrar el aviso completo')
    expect(screen.queryByRole('button', { name: 'Acepto' })).toBeNull()
  })

  it('si el aviso cambió mientras lo leía, muestra el nuevo y lo dice', async () => {
    const { control, user } = montar({ inicio: porAceptar })
    const acepto = await screen.findByRole('button', { name: 'Acepto' })
    control.respuestasRpc.portal_aceptar_aviso = { data: null, error: { code: '42501', message: 'cambió' } }
    control.respuestasRpc.portal_inicio = bien({ ...porAceptar, aviso: { version: 2, texto: 'Texto nuevo inventado.' } })
    await user.click(acepto)
    expect(await screen.findByText('Texto nuevo inventado.')).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent('El aviso cambió')
  })

  it('sin señal abre con lo guardado; si después dice cerrado, se cierra y se borra', async () => {
    const primera = montar()
    await screen.findByText('Los Mezquites')
    expect(guardado()).toContain('Granja Inventada')
    primera.unmount()

    const { control } = montar()
    control.respuestasRpc.portal_inicio = { data: null, error: ERROR_SIN_SENAL }
    expect(await screen.findByText('Granja Inventada')).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(cerrado)
    await volverALaApp()
    expect(await screen.findByRole('heading', { name: /no está abierto/ })).toBeVisible()
    expect(guardado()).toBeNull()
  })

  it('sin respuesta y sin nada guardado ofrece revisar otra vez', async () => {
    const { control, user } = montar({ inicio: null })
    expect(await screen.findByRole('heading', { name: 'No pudimos abrir el portal' })).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await user.click(screen.getByRole('button', { name: 'Revisar otra vez' }))
    expect(await screen.findByRole('heading', { name: 'Mi granja' })).toBeVisible()
  })
})

describe('Las secciones del portal', () => {
  const caso = { id: 'i1', folio: 'PRUEBA01', categoria: 'entrega', urgencia: 'normal', estado: 'en_atencion', granja: null, abierta_en: '2026-12-01T15:00:00Z', ultimo_en: '2026-12-02T15:00:00Z', ultimo_del_equipo: true }
  const barra = () => within(screen.getByRole('navigation', { name: 'Secciones del portal' }))

  it('cuatro en la barra, cada una abre la suya, y Cuenta sale en Inicio', async () => {
    const app = montar()
    await app.user.click(await screen.findByRole('link', { name: /^Cuenta/ }))
    expect(app.ruta()).toBe('/portal/cuenta')
    expect(await screen.findByRole('heading', { name: 'Cuenta', level: 1 })).toBeVisible()
    expect(barra().getAllByRole('link').map((l) => l.textContent)).toEqual(['Inicio', 'Biblioteca', 'Incidencias', 'Solicitudes'])
    for (const seccion of ['Biblioteca', 'Incidencias', 'Solicitudes']) {
      await app.user.click(barra().getByRole('link', { name: seccion }))
      expect(await screen.findByRole('heading', { name: seccion, level: 1 })).toBeVisible()
      expect(barra().getByRole('link', { name: seccion })).toHaveAttribute('aria-current', 'page')
    }
  })

  it('«Le respondieron» sale en Inicio y en la barra con una sola consulta', async () => {
    const { cliente } = montar({ casos: [caso, { ...caso, id: 'i2', ultimo_del_equipo: false }] })
    expect(await screen.findByText('1 caso con respuesta nueva')).toBeVisible()
    expect(barra().getByRole('link', { name: 'Incidencias. Le respondieron' })).toBeVisible()
    expect(cliente.rpc.mock.calls.filter(([nombre]) => nombre === 'portal_incidencias')).toHaveLength(1)
  })

  it('Mi granja lleva a reportar con la categoría elegida; es su único botón amarillo', async () => {
    const app = montar()
    const enlace = await screen.findByRole('link', { name: 'Algo pasa con mis aves' })
    await screen.findByText('Los Mezquites')
    expect([...document.querySelectorAll('.bg-yema')]).toEqual([enlace])
    await app.user.click(enlace)
    expect(await screen.findByRole('radio', { name: /Salud de las aves/ })).toBeChecked()
    expect(screen.queryByRole('navigation', { name: 'Secciones del portal' })).toBeNull()
  })

  it.each<[TipoCliente, string]>([
    ['productor', 'Mi granja'],
    ['empresa', 'Mis pedidos'],
    ['gobierno', 'Mi programa'],
    ['fundacion', 'Mi programa'],
    ['socio_ciidenna', 'Mi centro'],
  ])('el Inicio de %s es «%s», lleva a Cuenta y a Ayuda, y tiene todo lo que señala su recorrido', async (tipo, titulo) => {
    montar({ inicio: { ...abierto, organizaciones: [{ ...GRANJA, tipo }] } })
    expect(await screen.findByRole('heading', { name: titulo, level: 1 })).toBeVisible()
    const inicio = within(screen.getByRole('main'))
    expect(inicio.getByRole('link', { name: /^Cuenta/ })).toBeVisible()
    expect(inicio.getByRole('link', { name: /^Ayuda/ })).toHaveAttribute('href', '/portal/ayuda')
    expect(document.querySelector('#contenido [data-recorrido-lista]')).not.toBeNull()
    for (const ancla of recorridoPortal(tipo).pasos.flatMap((p) => p.anclas)) expect(document.querySelectorAll(`[data-recorrido="${ancla}"]`), ancla).toHaveLength(1)
  })
})

describe('Inicio y Cuenta', () => {
  it('Mi granja muestra aves, edad y recomendaciones; las vacunas sin aprobar no aparecen', async () => {
    const { cliente } = montar()
    expect(await screen.findByText('22 semanas')).toBeVisible()
    expect(screen.getByText('30')).toBeVisible()
    expect(screen.getByText('5 de octubre de 2026')).toBeVisible()
    expect(screen.getByText(/Abrir las cortinas por la mañana/)).toBeVisible()
    expect(screen.queryByText(/vacunas/i)).toBeNull()
    expect(cliente.rpc).toHaveBeenCalledWith('portal_mi_granja', { p_org: GRANJA.id })
  })

  it('con varias granjas se elige una, y sin edad no se inventa', async () => {
    const otra = { ...DATOS_GRANJA, id: 'g2', nombre: 'La Loma', semanas_edad: null, seguimientos: [], proximas_vacunas: [] }
    const { user } = montar({ granjas: [DATOS_GRANJA, otra] })
    await user.click(await screen.findByRole('radio', { name: 'La Loma' }))
    expect(screen.getByRole('heading', { name: 'La Loma' })).toBeVisible()
    expect(screen.queryByText('Edad de las aves')).toBeNull()
    expect(screen.getByText('No hay vacunas próximas.')).toBeVisible()
    expect(screen.getByText('Aún no hay visitas')).toBeVisible()
  })

  it('si Mi granja ya no tiene acceso, vuelve a preguntar por el portal', async () => {
    const { control } = montar({ granjas: null })
    await screen.findByText('Aún no hay granjas')
    control.respuestasRpc.portal_mi_granja = { data: null, error: { code: '42501', message: 'no' } }
    control.respuestasRpc.portal_inicio = bien(cerrado)
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    await act(async () => void window.dispatchEvent(new Event('offline')))
    Reflect.deleteProperty(navigator, 'onLine')
    await act(async () => void window.dispatchEvent(new Event('online')))
    expect(await screen.findByRole('heading', { name: /no está abierto/ })).toBeVisible()
  })

  it('en Cuenta cambia de organización, lee el aviso y sale; al salir se borra lo guardado', async () => {
    const app = montar({ inicio: { ...abierto, organizaciones: [GRANJA, SOCIA] }, ruta: '/portal/cuenta' })
    await app.user.click(await screen.findByRole('radio', { name: 'Socia Inventada' }))
    expect(JSON.parse(guardado()!).elegida).toBe(SOCIA.id)
    await app.user.click(screen.getByRole('button', { name: /Aviso de privacidad/ }))
    expect(screen.getByText(/Último párrafo inventado/)).toBeVisible()
    await app.user.click(screen.getByRole('link', { name: 'Inicio' }))
    expect(await screen.findByRole('heading', { name: 'Mi centro' })).toBeVisible()

    await app.user.click(screen.getAllByRole('link', { name: /Cuenta/ })[0]!)
    await app.user.click(await screen.findByRole('link', { name: 'Salir' }))
    expect(await screen.findByRole('heading', { name: '¿Quiere salir?' })).toBeVisible()
    await app.user.click(screen.getByRole('button', { name: 'Salir' }))
    await waitFor(() => expect(app.ruta()).toBe('/entrar'))
    expect(guardado()).toBeNull()
  })
})

describe('El teléfono de atención en el aviso', () => {
  it('sale con su horario; sin teléfono, o con una base anterior, no', async () => {
    const primera = montar({ inicio: { ...porAceptar, contacto: { telefono: '2290000000', horario: 'De 9 a 5' } } })
    expect(await screen.findByText('¿Tiene dudas? Llámenos.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Llamar al 229 000 0000' })).toHaveAttribute('href', 'tel:+522290000000')
    expect(screen.getByText('Horario: De 9 a 5')).toBeVisible()
    primera.unmount()
    for (const contacto of [null, undefined]) {
      const otra = montar({ inicio: { ...porAceptar, contacto } })
      expect(await screen.findByRole('button', { name: 'Acepto' })).toBeVisible()
      expect(screen.queryByText(/Llámenos/)).toBeNull()
      otra.unmount()
    }
  })
})

describe('Lo que se guarda en el celular', () => {
  let celular: ReturnType<typeof crearCachesFalsas>
  const enLinea = (valor: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => valor })
  const granjasGuardadas = () => [...celular.cajas.values()].flatMap((c) => [...c.keys()]).filter((url) => url.endsWith('/granja'))
  const VIMOS = String.raw`Esto es lo que vimos el \d+ de \p{L}+ de \d{4}\.`

  beforeEach(() => {
    celular = crearCachesFalsas()
    vi.stubGlobal('caches', celular.caches)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'onLine')
  })
  async function verla() {
    const app = montar()
    await screen.findByText('22 semanas')
    await waitFor(() => expect(granjasGuardadas()).toHaveLength(1))
    return app
  }

  it('Mi granja abre sin señal con la fecha de lo que vio; al volver la señal se actualiza', async () => {
    ;(await verla()).unmount()
    enLinea(false)
    const { control } = montar()
    control.respuestasRpc.portal_inicio = { data: null, error: ERROR_SIN_SENAL }
    expect(await screen.findByText(new RegExp(`^Sin conexión\\. ${VIMOS}$`, 'u'))).toBeVisible()
    expect(screen.getByText('22 semanas')).toBeVisible()
    expect(document.querySelectorAll('.bg-yema')).toHaveLength(1)

    control.respuestasRpc.portal_mi_granja = bien([{ ...DATOS_GRANJA, semanas_edad: 23 }])
    enLinea(true)
    await act(async () => void window.dispatchEvent(new Event('online')))
    expect(await screen.findByText('23 semanas')).toBeVisible()
    expect(screen.queryByText(/Esto es lo que vimos/)).toBeNull()
  })

  it('con señal, si falla lo dice y se puede reintentar; el reporte nuevo usa esas granjas', async () => {
    ;(await verla()).unmount()
    const { control, user } = montar({ granjas: null })
    control.respuestasRpc.portal_mi_granja = { data: null, error: { code: '57014', message: 'tardó' } }
    expect(await screen.findByText(new RegExp(`^No se pudo actualizar\\. ${VIMOS}$`, 'u'))).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Algo pasa con mis aves' }))
    expect(await screen.findByLabelText(/Cuéntenos qué pasa/)).toBeVisible()
    expect(screen.queryByText(/No pudimos traer sus granjas/)).toBeNull()
    await user.click(screen.getByRole('link', { name: /^Volver/ }))
    control.respuestasRpc.portal_mi_granja = bien([DATOS_GRANJA])
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.queryByText(/Esto es lo que vimos/)).toBeNull())
  })

  it('se borra al salir', async () => {
    const { user } = await verla()
    await user.click(screen.getByRole('link', { name: /^Cuenta/ }))
    await user.click(await screen.findByRole('link', { name: 'Salir' }))
    await user.click(await screen.findByRole('button', { name: 'Salir' }))
    await waitFor(() => expect(granjasGuardadas()).toEqual([]))
  })

  it('al cerrarse el portal se borra la granja, pero el reporte sin enviar se queda y se dice; al abrirse sigue ahí', async () => {
    const { control } = await verla()
    const reporte = claveReporte(UID_PRUEBA, GRANJA.id)
    localStorage.setItem(reporte, '{"texto":"Inventado"}')
    control.respuestasRpc.portal_inicio = bien(porAceptar)
    await volverALaApp()
    expect(await screen.findByRole('button', { name: 'Acepto' })).toBeVisible()
    expect([granjasGuardadas().length, localStorage.getItem(reporte)]).toEqual([1, '{"texto":"Inventado"}'])
    control.respuestasRpc.portal_inicio = bien(cerrado)
    await volverALaApp()
    expect(await screen.findByRole('heading', { name: /no está abierto/ })).toBeVisible()
    await waitFor(() => expect(granjasGuardadas()).toEqual([]))
    expect(localStorage.getItem(reporte)).not.toBeNull()
    expect(screen.getByText(/También el reporte que no ha enviado, en este celular\./)).toBeVisible()
    control.respuestasRpc.portal_inicio = bien(abierto)
    await volverALaApp()
    expect(await screen.findByText('Tiene un reporte sin enviar')).toBeVisible()
    // Dejó de ser suya: ahora sí se borra.
    control.respuestasRpc.portal_inicio = bien({ ...cerrado, suyas: [] })
    await volverALaApp()
    expect(await screen.findByRole('heading', { name: /no está abierto/ })).toBeVisible()
    expect(localStorage.getItem(reporte)).toBeNull()
  })

  it.each([null, undefined])('si la base no dice cuáles son suyas (%s), no se borra ningún reporte', async (suyas) => {
    const reporte = claveReporte(UID_PRUEBA, GRANJA.id)
    localStorage.setItem(reporte, '{"texto":"Inventado"}')
    montar({ inicio: { ...cerrado, suyas } })
    expect(await screen.findByRole('heading', { name: /no está abierto/ })).toBeVisible()
    expect(localStorage.getItem(reporte)).not.toBeNull()
  })

  describe('Salir con un reporte sin enviar', () => {
    const amarillos = () => [...document.querySelectorAll('.bg-yema')].map((b) => b.textContent)

    it('lo dice, y lo amarillo es seguir con él, aunque sea de otra de sus organizaciones', async () => {
      const reporte = claveReporte(UID_PRUEBA, SOCIA.id)
      localStorage.setItem(reporte, '{"texto":"Se rompió el bebedero","categoria":"equipo","urgencia":"normal","fecha":"2026-12-01T15:00:00Z"}')
      const app = montar({ inicio: { ...abierto, organizaciones: [GRANJA, SOCIA], suyas: [GRANJA.id, SOCIA.id] } })
      await app.user.click(await screen.findByRole('link', { name: /^Cuenta/ }))
      await app.user.click(await screen.findByRole('link', { name: 'Salir' }))
      expect(await screen.findByText('Tiene un reporte sin enviar')).toBeVisible()
      expect(screen.getByText('Si sale, se borra.')).toBeVisible()
      expect(amarillos()).toEqual(['Seguir con el reporte'])
      await app.user.click(screen.getByRole('button', { name: 'Seguir con el reporte' }))
      expect(await screen.findByLabelText(/Cuéntenos qué pasa/)).toHaveValue('Se rompió el bebedero')

      await act(() => app.router.navigate('/salir'))
      await app.user.click(await screen.findByRole('button', { name: 'Salir' }))
      await waitFor(() => expect(app.ruta()).toBe('/entrar'))
      expect(localStorage.getItem(reporte)).toBeNull()
    })

    it('con el portal cerrado también lo dice, y lo amarillo es quedarse', async () => {
      localStorage.setItem(claveReporte(UID_PRUEBA, GRANJA.id), '{"texto":"Inventado"}')
      const app = montar({ inicio: cerrado })
      await app.user.click(await screen.findByRole('link', { name: 'Salir' }))
      expect(await screen.findByText('Tiene un reporte sin enviar')).toBeVisible()
      expect(amarillos()).toEqual(['Quedarme'])
    })

    it('sin reporte no dice nada y lo amarillo es salir', async () => {
      montar({ ruta: '/salir' })
      expect(await screen.findByRole('heading', { name: '¿Quiere salir?' })).toBeVisible()
      expect(screen.queryByText(/sin enviar/)).toBeNull()
      expect(amarillos()).toEqual(['Salir'])
    })
  })

  it('cuando una organización deja de ser suya se borra lo de esa, y nada más', async () => {
    const [suyo, deOtra, deOtraPersona] = [claveReporte(UID_PRUEBA, GRANJA.id), claveReporte(UID_PRUEBA, SOCIA.id), claveReporte('otra-persona', SOCIA.id)]
    for (const clave of [suyo, deOtra, deOtraPersona]) localStorage.setItem(clave, '{"texto":"Inventado"}')
    montar()
    expect(await screen.findByText('Tiene un reporte sin enviar')).toBeVisible()
    await waitFor(() => expect(localStorage.getItem(deOtra)).toBeNull())
    expect([localStorage.getItem(suyo), localStorage.getItem(deOtraPersona)]).not.toContain(null)
  })
})
