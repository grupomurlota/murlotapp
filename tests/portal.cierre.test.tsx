import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { recorridoPortal } from '../src/features/recorrido/pasos'
import { leerMemoria } from '../src/lib/recorrido/memoria'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA, type Respuesta } from './apoyo/clienteFalso'
import { medirAnclas } from './apoyo/medirAnclas'
import { montarApp } from './apoyo/montar'

/* Avisos, Ayuda y recorrido del portal con las rutas y el marco reales (RF-AVI-01, RF-ACC-12, RF-ACC-13). Datos INVENTADOS. */
const GRANJA = { id: '00000000-0000-4000-8000-0000000000c1', nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_usuario' }
const bien = (data: unknown): Respuesta => ({ data, error: null })

function abrir(ruta: string, opciones?: Parameters<typeof montarApp>[2]) {
  const falso = crearClienteFalso({
    sesion: crearSesionFalsa(),
    tablas: { personas: [{ id: UID_PRUEBA, nombre: 'Rosa Prueba', activa: true }], membresias: [membresia('cliente_usuario')] },
  })
  Object.assign(falso.control.respuestasRpc, {
    portal_inicio: bien({ estado: 'abierto', organizaciones: [GRANJA], aviso: { version: 1, texto: 'Aviso inventado.' } }),
    portal_mi_granja: bien([]),
    portal_incidencias: bien([]),
    portal_avisos: bien({ calculado_en: new Date().toISOString(), visto_hasta: null, faltaron: [], avisos: [] }),
  })
  const { router } = montarApp(falso.comoSupabase, ruta, opciones)
  return { user: userEvent.setup(), ruta: () => router.state.location.pathname }
}

let medidas: ReturnType<typeof medirAnclas>
beforeEach(() => {
  localStorage.clear()
  medidas = medirAnclas({})
})
afterEach(() => medidas.deshacer())

it('con una sola organización, su nombre no lleva a cambiar', async () => {
  abrir('/portal')
  expect(await screen.findByText('Granja Inventada')).toBeVisible()
  expect(screen.queryByRole('link', { name: /Cambiar/ })).toBeNull()
})

it('la campana y la Ayuda abren desde Inicio, y las dos regresan con la flecha', async () => {
  const { user, ruta } = abrir('/portal')
  await user.click(await screen.findByRole('link', { name: 'Avisos. Ninguno nuevo' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Avisos' })).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Volver a Inicio' }))
  await user.click(await screen.findByRole('link', { name: /^Ayuda/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Ayuda' })).toBeInTheDocument()
  expect(ruta()).toBe('/portal/ayuda')
  await user.click(screen.getByRole('link', { name: 'Volver a Inicio' }))
  await waitFor(() => expect(ruta()).toBe('/portal'))
})

it('«Repetir recorrido» lo abre en Inicio; mientras está abierto lo demás queda inerte, y señala de verdad cada parte', async () => {
  const { user, ruta } = abrir('/portal/ayuda')
  await user.click(await screen.findByRole('button', { name: 'Repetir recorrido' }))
  const { pasos } = recorridoPortal('productor')
  for (const [i, { titulo, anclas }] of pasos.entries()) {
    const paso = await screen.findByRole('dialog', { name: titulo })
    expect(ruta()).toBe('/portal')
    expect(document.querySelector(`[data-recorrido="${anclas[0]}"]`), anclas[0]).not.toBeNull()
    for (const parte of [document.getElementById('contenido'), document.querySelector('header'), document.querySelector('nav')]) {
      expect(parte?.closest('[inert]')).not.toBeNull()
    }
    expect(paso.closest('[inert]')).toBeNull()
    await user.click(within(paso).getByRole('button', { name: i === pasos.length - 1 ? 'Terminar' : 'Siguiente' }))
  }
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.querySelector('[inert]')).toBeNull()
})

it('la primera vez empieza solo, y saltarlo se recuerda', async () => {
  const { user } = abrir('/portal', { recorridoSolo: true })
  await user.click(await screen.findByRole('button', { name: 'Saltar recorrido' }, { timeout: 8000 }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(leerMemoria(UID_PRUEBA).vistos).toEqual({ 'portal.productor': 1 })
}, 15_000)
