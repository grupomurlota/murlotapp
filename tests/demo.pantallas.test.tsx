/**
 * Modo demostración: pantallas (aviso, entrada por persona, reinicio) y datos inventados.
 * Todo inventado (personas @ejemplo.test). La contraseña de demostración se simula.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, Link, MemoryRouter, Route, Routes } from 'react-router'
import { AvisoDemo } from '../src/features/demo/AvisoDemo'
import { db as baseApp } from '../src/lib/offline/db'
import { App } from '../src/App'
import { BotonReiniciarDemo } from '../src/features/demo/BotonReiniciarDemo'
import { DIAS_HISTORIAL, generarDatosDemo, sumarDias } from '../src/lib/demo/datos'
import { crearAzar, semillaDeTexto } from '../src/lib/demo/azar'
import { PERSONAS_DEMO, rolesYCentroDemo } from '../src/lib/demo/personas'
import { idTarea } from '../src/lib/routines/tareas'
import { rutas, type RouterApp } from '../src/router'
import type { BaseDePrueba, CodigoCentro } from '../supabase/tests/harness'
import { crearClienteFalso, crearSesionFalsa, membresia, UID_PRUEBA } from './apoyo/clienteFalso'

const { CONTRASENA_SIMULADA, reiniciarDemo } = vi.hoisted(() => ({
  CONTRASENA_SIMULADA: 'contrasena-simulada-de-prueba',
  reiniciarDemo: vi.fn(async () => {}),
}))

vi.mock('../src/lib/demo/clienteDemo', () => ({ CONTRASENA_DEMO: CONTRASENA_SIMULADA }))
vi.mock('../src/lib/demo/baseLocal', () => ({ reiniciarDemo: () => reiniciarDemo() }))

function montar(cliente: SupabaseClient, ruta: string, modoDemo: boolean) {
  const router = createMemoryRouter(rutas, { initialEntries: [ruta] }) as unknown as RouterApp
  return render(<App cliente={cliente} router={router} modoDemo={modoDemo} />)
}

beforeEach(() => {
  localStorage.clear()
  reiniciarDemo.mockClear()
})

describe('Entrar en modo demostración', () => {
  it('muestra un renglón por persona y deja el formulario normal plegado', async () => {
    const { comoSupabase } = crearClienteFalso()
    montar(comoSupabase, '/entrar', true)

    expect(await screen.findByRole('heading', { name: 'Elige con quién entrar' })).toBeInTheDocument()
    for (const persona of PERSONAS_DEMO) {
      const renglon = screen.getByRole('button', { name: new RegExp(`^Entrar como ${persona.nombre}`) })
      expect(renglon).toHaveTextContent(rolesYCentroDemo(persona))
      expect(renglon).toHaveTextContent(persona.descripcion)
    }
    expect(screen.getByText(/Entras por primera vez/)).toBeInTheDocument()
    // La contraseña de demostración nunca aparece en pantalla.
    expect(screen.queryByText(new RegExp(CONTRASENA_SIMULADA))).not.toBeInTheDocument()

    const plegado = screen.getByText('Entrar con correo y contraseña').closest('details')
    expect(plegado).not.toBeNull()
    expect(plegado).not.toHaveAttribute('open')
    expect(within(plegado as HTMLElement).getByLabelText('Correo o usuario')).toBeInTheDocument()
  })

  it('al pulsar una persona entra con su correo y la contraseña de demostración', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    montar(comoSupabase, '/entrar', true)
    const usuario = userEvent.setup()
    const graciela = PERSONAS_DEMO.find((p) => p.email.startsWith('graciela.'))!

    await usuario.click(await screen.findByRole('button', { name: new RegExp(`^Entrar como ${graciela.nombre}`) }))

    await waitFor(() =>
      expect(cliente.auth.signInWithPassword).toHaveBeenCalledWith({ email: graciela.email, password: CONTRASENA_SIMULADA }),
    )
  })

  it('mientras entra lo dice y no acepta otra persona; si falla, lo dice', async () => {
    const { cliente, comoSupabase } = crearClienteFalso()
    let terminar!: (r: { data: { user: null; session: null }; error: unknown }) => void
    cliente.auth.signInWithPassword.mockReturnValueOnce(new Promise((r) => (terminar = r)))
    montar(comoSupabase, '/entrar', true)
    const usuario = userEvent.setup()
    const [una, otra] = PERSONAS_DEMO
    await usuario.click(await screen.findByRole('button', { name: new RegExp(`^Entrar como ${una!.nombre}`) }))
    expect(await screen.findByRole('button', { name: new RegExp(`${una!.nombre}.*Entrando…`) })).toBeInTheDocument()
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain(`Entrando como ${una!.nombre.split(' ')[0]}. La primera vez tarda un poco.`)
    await usuario.click(screen.getByRole('button', { name: new RegExp(`^Entrar como ${otra!.nombre}`) }))
    await waitFor(() => expect(cliente.auth.signInWithPassword).toHaveBeenCalledOnce())
    await act(async () => terminar({ data: { user: null, session: null }, error: new Error('falla simulada') }))
    expect(screen.getByRole('alert')).toHaveTextContent(`No pudimos entrar como ${una!.nombre.split(' ')[0]}`)
    expect(screen.queryByText(/Entrando…/)).toBeNull()
  })

  it('con la sesión iniciada va a su espacio como al entrar normalmente', async () => {
    const VERANDA = '00000000-0000-4000-8000-0000000000a1'
    const { cliente, comoSupabase } = crearClienteFalso({
      tablas: {
        personas: [{ id: UID_PRUEBA, nombre: 'Persona Prueba', activa: true }],
        membresias: [membresia('campo', VERANDA)],
        centros: [{ id: VERANDA, codigo: 'VER', nombre: 'Centro Prueba Veranda', activo: true }],
      },
    })
    // Al entrar, el cliente avisa el cambio de sesión como supabase-js (el falso lo hace al refrescar).
    cliente.auth.signInWithPassword.mockImplementationOnce(async () => {
      await cliente.auth.refreshSession()
      return { data: { user: null, session: null }, error: null }
    })
    montar(comoSupabase, '/entrar', true)
    const usuario = userEvent.setup()

    await usuario.click(await screen.findByRole('button', { name: new RegExp(`^Entrar como ${PERSONAS_DEMO[4]!.nombre}`) }))

    expect(await screen.findByRole('link', { name: 'Hoy', current: 'page' })).toBeInTheDocument()
  })

  it('sin modo demostración, Entrar no muestra personas ni el aviso', async () => {
    const { comoSupabase } = crearClienteFalso()
    montar(comoSupabase, '/entrar', false)
    expect(await screen.findByRole('heading', { name: 'Entrar a MurlotApp' })).toBeInTheDocument()
    expect(screen.queryByText('Elige con quién entrar')).not.toBeInTheDocument()
    expect(screen.queryByText(/Modo demostración/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Correo o usuario')).toBeVisible()
  })
})

describe('Aviso de modo demostración', () => {
  const VERANDA = '00000000-0000-4000-8000-0000000000a1'
  const tablas = {
    personas: [{ id: UID_PRUEBA, nombre: 'Persona Prueba', activa: true }],
    membresias: [membresia('campo', VERANDA)],
    centros: [{ id: VERANDA, codigo: 'VER', nombre: 'Centro Prueba Veranda', activo: true }],
  }

  it('aparece en Entrar y explica qué es', async () => {
    const { comoSupabase } = crearClienteFalso()
    montar(comoSupabase, '/entrar', true)
    const aviso = await screen.findByRole('region', { name: 'Modo demostración' })
    expect(aviso).toHaveTextContent('datos inventados, guardados solo en este dispositivo')

    const boton = within(aviso).getByRole('button', { name: 'Qué es esto' })
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    await userEvent.setup().click(boton)
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    expect(within(aviso).getByText(/nada es información real/)).toBeVisible()
  })

  it('se cierra al cambiar de pantalla', async () => {
    render(
      <MemoryRouter initialEntries={['/uno']}>
        <AvisoDemo />
        <Routes>
          <Route path="/uno" element={<Link to="/dos">Ir a dos</Link>} />
          <Route path="/dos" element={<p>Pantalla dos</p>} />
        </Routes>
      </MemoryRouter>,
    )
    const usuario = userEvent.setup()
    await usuario.click(screen.getByRole('button', { name: 'Qué es esto' }))
    expect(screen.getByText(/nada es información real/)).toBeVisible()
    await usuario.click(screen.getByRole('link', { name: 'Ir a dos' }))
    expect(await screen.findByText('Pantalla dos')).toBeInTheDocument()
    expect(screen.getByText(/nada es información real/)).not.toBeVisible()
    expect(screen.getByRole('button', { name: 'Qué es esto' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('avisa si otra pestaña tomó la demostración', async () => {
    render(<AvisoDemo />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    act(() => {
      window.dispatchEvent(new Event('murlotapp-demo-cedida'))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('La demostración se abrió en otra pestaña')
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument()
  })

  it('en Centros la explicación va fuera de la franja fija', async () => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas })
    montar(comoSupabase, '/centros/mas', true)
    expect(await screen.findByRole('heading', { name: 'Más', level: 1 })).toBeInTheDocument()
    const aviso = screen.getByRole('region', { name: 'Modo demostración' })
    await userEvent.setup().click(within(aviso).getByRole('button', { name: 'Qué es esto' }))
    const explicacion = screen.getByText(/nada es información real/)
    expect(explicacion).toBeVisible()
    expect(aviso).not.toContainElement(explicacion)
    expect(explicacion.closest('.sticky')).toBeNull()
    expect(aviso.closest('.sticky')).not.toBeNull()
  })

  it('aparece en Centros con el reinicio en Más, solo en modo demostración', async () => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas })
    montar(comoSupabase, '/centros/mas', true)
    expect(await screen.findByRole('heading', { name: 'Más', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Modo demostración' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reiniciar datos de demostración' })).toBeInTheDocument()
  })

  it('no aparece en Centros fuera del modo demostración', async () => {
    const { comoSupabase } = crearClienteFalso({ sesion: crearSesionFalsa(), tablas })
    montar(comoSupabase, '/centros/mas', false)
    expect(await screen.findByRole('heading', { name: 'Más', level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Modo demostración' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reiniciar datos de demostración' })).not.toBeInTheDocument()
  })

  it('aparece en el Mando con el reinicio en el menú', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { ...tablas, membresias: [membresia('direccion', null)] },
    })
    montar(comoSupabase, '/mando/red', true)
    expect(await screen.findByRole('link', { name: 'Red', current: 'page' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Modo demostración' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Reiniciar datos de demostración' }).length).toBeGreaterThan(0)
  })

  it('el Mando sin modo demostración no lo muestra', async () => {
    const { comoSupabase } = crearClienteFalso({
      sesion: crearSesionFalsa(),
      tablas: { ...tablas, membresias: [membresia('direccion', null)] },
    })
    montar(comoSupabase, '/mando/red', false)
    expect(await screen.findByRole('link', { name: 'Red', current: 'page' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Modo demostración' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reiniciar datos de demostración' })).not.toBeInTheDocument()
  })
})

describe('Reiniciar datos de demostración', () => {
  it('pide confirmación, reinicia la base local y recarga', async () => {
    const recargar = vi.fn()
    render(<BotonReiniciarDemo recargar={recargar} />)
    const usuario = userEvent.setup()

    await usuario.click(screen.getByRole('button', { name: 'Reiniciar datos de demostración' }))
    expect(screen.getByRole('alertdialog', { name: '¿Reiniciar los datos de demostración?' })).toHaveFocus()
    expect(reiniciarDemo).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(reiniciarDemo).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Reiniciar datos de demostración' })).toHaveFocus()

    await usuario.click(screen.getByRole('button', { name: 'Reiniciar datos de demostración' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, reiniciar' }))
    await waitFor(() => expect(recargar).toHaveBeenCalled())
    expect(reiniciarDemo).toHaveBeenCalledTimes(1)
  })

  it('borra también la caché y la cola de la app (Dexie) y el perfil guardado, pero nada más', async () => {
    localStorage.setItem('murlotapp.perfil.persona-prueba', '{}')
    localStorage.setItem('murlotapp.centroActivo', 'centro-prueba')
    localStorage.setItem('murlotapp.centroActivo.persona-prueba', 'centro-prueba')
    localStorage.setItem(`murlotapp.recorrido.${UID_PRUEBA}`, '{}')
    localStorage.setItem(`murlotapp.portal.${UID_PRUEBA}`, '{}')
    localStorage.setItem('otra.llave', 'se queda')
    await baseApp.sincronizaciones.put({ centroId: 'centro-prueba', sincronizadoEn: '2026-12-18T08:00:00Z', fechaTareas: '2026-12-18' })
    expect(await baseApp.sincronizaciones.count()).toBe(1)

    const recargar = vi.fn()
    render(<BotonReiniciarDemo recargar={recargar} />)
    const usuario = userEvent.setup()
    await usuario.click(screen.getByRole('button', { name: 'Reiniciar datos de demostración' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, reiniciar' }))
    await waitFor(() => expect(recargar).toHaveBeenCalled())

    expect(localStorage.getItem('murlotapp.perfil.persona-prueba')).toBeNull()
    expect(localStorage.getItem('murlotapp.centroActivo')).toBeNull()
    expect(localStorage.getItem('murlotapp.centroActivo.persona-prueba')).toBeNull()
    expect(localStorage.getItem(`murlotapp.recorrido.${UID_PRUEBA}`)).toBeNull()
    expect(localStorage.getItem(`murlotapp.portal.${UID_PRUEBA}`)).toBeNull()
    expect(localStorage.getItem('otra.llave')).toBe('se queda')
    expect(await baseApp.sincronizaciones.count()).toBe(0)
  })

  it('en el menú del Mando el foco se distingue: blanco sobre noche y tinta dentro de la confirmación, que va sobre costal', async () => {
    render(<BotonReiniciarDemo enMenu recargar={vi.fn()} />)
    const abrir = screen.getByRole('button', { name: 'Reiniciar datos de demostración' })
    expect(abrir).toHaveClass('focus-visible:outline-white')
    await userEvent.setup().click(abrir)
    for (const nombre of ['Sí, reiniciar', 'Cancelar']) {
      expect(screen.getByRole('button', { name: nombre })).toHaveClass('focus-visible:outline-tinta')
    }
    expect(screen.getByRole('alertdialog').parentElement).toHaveClass('bg-costal')
  })

  it('si falla, lo dice y no recarga', async () => {
    reiniciarDemo.mockRejectedValueOnce(new Error('falla simulada'))
    const recargar = vi.fn()
    render(<BotonReiniciarDemo recargar={recargar} />)
    const usuario = userEvent.setup()
    await usuario.click(screen.getByRole('button', { name: 'Reiniciar datos de demostración' }))
    await usuario.click(screen.getByRole('button', { name: 'Sí, reiniciar' }))
    expect(await screen.findByText(/No se pudieron reiniciar los datos/)).toBeInTheDocument()
    expect(recargar).not.toHaveBeenCalled()
  })
})

describe('Personas de demostración', () => {
  it('son inventadas, con ids y correos únicos @ejemplo.test', () => {
    const ids = new Set(PERSONAS_DEMO.map((p) => p.id))
    const correos = new Set(PERSONAS_DEMO.map((p) => p.email))
    expect(ids.size).toBe(PERSONAS_DEMO.length)
    expect(correos.size).toBe(PERSONAS_DEMO.length)
    for (const p of PERSONAS_DEMO) {
      expect(p.email).toMatch(/^[a-z]+\.[a-z]+@ejemplo\.test$/)
      expect(p.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(p.roles.length).toBeGreaterThan(0)
      expect(p.descripcion.length).toBeGreaterThan(0)
    }
  })

  it('cubren los roles del piloto y una persona con cambio de contraseña obligatorio', () => {
    const tiene = (rol: string, centro: string | null) =>
      PERSONAS_DEMO.some((p) => p.roles.some((r) => r.rol === rol && r.centroCodigo === centro))
    expect(tiene('direccion', null)).toBe(true)
    expect(tiene('admin_app', null)).toBe(true)
    expect(tiene('mvz', null)).toBe(true)
    expect(tiene('administracion', null)).toBe(true)
    expect(tiene('responsable_centro', 'VER')).toBe(true)
    expect(tiene('campo', 'VER')).toBe(true)
    expect(tiene('responsable_centro', 'CDMX')).toBe(true)
    expect(tiene('campo', 'CDMX')).toBe(true)
    expect(tiene('logistica', 'CDMX')).toBe(true)
    const nueva = PERSONAS_DEMO.filter((p) => p.mustChangePassword)
    expect(nueva).toHaveLength(1)
    expect(nueva[0]!.roles).toEqual([{ rol: 'campo', centroCodigo: 'VER' }])
  })
})

describe('Generador pseudoaleatorio', () => {
  it('misma semilla, mismos números; enteros dentro del rango', () => {
    const a = crearAzar(semillaDeTexto('prueba'))
    const b = crearAzar(semillaDeTexto('prueba'))
    const serieA = Array.from({ length: 50 }, () => a.entero(3, 7))
    const serieB = Array.from({ length: 50 }, () => b.entero(3, 7))
    expect(serieA).toEqual(serieB)
    expect(serieA.every((n) => n >= 3 && n <= 7)).toBe(true)
    expect(new Set(serieA).size).toBe(5)
    expect(crearAzar(1).siguiente()).not.toBe(crearAzar(2).siguiente())
    expect(() => a.elegir([])).toThrow()
  })
})

/* ------------------------------------------------------------------------------------------
 * Datos de demostración sobre la base de prueba (PGlite)
 * ---------------------------------------------------------------------------------------- */

/** Carga al equipo de demostración como lo hace la base local (superusuario). Los clientes no capturan: aquí no van. */
async function cargarPersonas(base: BaseDePrueba): Promise<void> {
  for (const p of PERSONAS_DEMO.filter((x) => x.roles.every((r) => !r.organizacionId))) {
    await base.db.query(`insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, $3::jsonb)`, [
      p.id,
      p.email,
      JSON.stringify(p.mustChangePassword ? { must_change_password: true } : {}),
    ])
    await base.db.query(`insert into public.personas (id, nombre, correo, activa) values ($1, $2, $3, true)`, [
      p.id,
      p.nombre,
      p.email,
    ])
    for (const r of p.roles) {
      await base.agregarMembresia(p.id, r.rol, r.centroCodigo as CodigoCentro | null, { desde: '2025-01-01' })
    }
  }
}

/**
 * El harness de permisos se carga con el `require` de Node (que ya entiende TypeScript) y no con
 * Vite: este archivo corre en jsdom para las pantallas, y en jsdom Vite reescribe el
 * `new URL('../', import.meta.url)` del harness como una dirección web y no encuentra las migraciones.
 */
function cargarHarness(): typeof import('../supabase/tests/harness') {
  const requerir = createRequire(resolve('package.json'))
  return requerir(resolve('supabase/tests/harness.ts')) as typeof import('../supabase/tests/harness')
}

async function baseConDatos(hoy: string): Promise<BaseDePrueba> {
  const base = await cargarHarness().crearBaseDePrueba({ demo: true })
  await cargarPersonas(base)
  await generarDatosDemo(base.db, { hoy })
  return base
}

interface FilaTareaDemo {
  id: string
  centro: string
  centro_id: string
  codigo: string
  por: string
  fecha: string
  area_id: string | null
  parvada_id: string | null
  estado: string
  motivo_omision: string | null
  creado_por: string | null
  revisada_por: string | null
  creado_en: string
  revisada_en: string | null
  id_base: string
}

async function leerTareas(base: BaseDePrueba): Promise<FilaTareaDemo[]> {
  const res = await base.db.query<FilaTareaDemo>(
    `select t.id::text as id, c.codigo as centro, c.id::text as centro_id, p.codigo, p.por,
            to_char(t.fecha, 'YYYY-MM-DD') as fecha, t.area_id::text as area_id, t.parvada_id::text as parvada_id,
            t.estado::text as estado, t.motivo_omision, t.creado_por::text as creado_por,
            t.revisada_por::text as revisada_por, t.creado_en::text as creado_en, t.revisada_en::text as revisada_en,
            public.id_tarea(t.centro_id, p.codigo, t.fecha,
              case p.por when 'parvada' then t.parvada_id when 'area' then t.area_id end)::text as id_base
       from public.tareas_rutina t
       join public.centros c on c.id = t.centro_id
       join public.plantillas_rutina p on p.id = t.plantilla_id
      order by c.codigo, t.fecha, p.codigo, t.area_id nulls first, t.parvada_id nulls first`,
  )
  return res.rows
}

describe('Datos de demostración (generarDatosDemo)', () => {
  // Viernes 18 de diciembre de 2026.
  const HOY = '2026-12-18'
  let base: BaseDePrueba
  let tareas: FilaTareaDemo[]

  beforeAll(async () => {
    base = await baseConDatos(HOY)
    tareas = await leerTareas(base)
  })
  afterAll(() => base.cerrar())

  it('crea tareas en los cinco centros desde que cada uno empezó, con ids UUID v5 válidos', () => {
    expect(tareas.length).toBeGreaterThan(100)
    const desde = sumarDias(HOY, -DIAS_HISTORIAL)
    for (const t of tareas) {
      expect(t.id).toBe(t.id_base)
      expect(t.id).toBe(idTarea(t.centro_id, t.codigo, t.fecha, t.parvada_id ?? t.area_id))
      expect(t.fecha >= desde && t.fecha <= HOY).toBe(true)
    }
    const primera = Object.fromEntries(['CDMX', 'VER', 'VCZ', 'TET', 'COL'].map((c) => [c, tareas.filter((t) => t.centro === c).map((t) => t.fecha).sort()[0]!]))
    expect(primera).toMatchObject({ CDMX: desde, VER: desde })
    // El lunes de hace 8 semanas y el de hace 3; la primera rutina, ese día o poco después.
    for (const c of ['VCZ', 'TET']) expect(primera[c]! >= '2026-10-19' && primera[c]! <= '2026-10-21', c).toBe(true)
    expect(primera.COL! >= '2026-11-23' && primera.COL! <= '2026-11-25').toBe(true)
    // Casi todos los días pasados tienen algo.
    const dias = new Set(tareas.filter((t) => t.fecha < HOY).map((t) => t.fecha))
    expect(dias.size).toBeGreaterThanOrEqual(DIAS_HISTORIAL - 2)
  })

  it('los estados son verosímiles: la mayoría enviadas o revisadas, pocas omitidas con motivo', () => {
    const pasadas = tareas.filter((t) => t.fecha < HOY)
    const cuenta = (estado: string) => pasadas.filter((t) => t.estado === estado).length
    expect(cuenta('enviada') + cuenta('revisada')).toBeGreaterThan(pasadas.length * 0.85)
    expect(cuenta('omitida')).toBeGreaterThan(0)
    expect(cuenta('omitida')).toBeLessThan(pasadas.length * 0.1)
    expect(pasadas.some((t) => t.estado === 'pendiente' || t.estado === 'borrador')).toBe(false)
    for (const t of pasadas.filter((x) => x.estado === 'omitida')) expect(t.motivo_omision?.trim()).toBeTruthy()
    for (const t of pasadas.filter((x) => x.estado === 'revisada' || x.estado === 'omitida')) {
      expect(t.revisada_por).not.toBeNull()
      expect(t.revisada_en).not.toBeNull()
    }

    const deHoy = tareas.filter((t) => t.fecha === HOY)
    for (const centro of ['VER', 'CDMX']) {
      expect(deHoy.some((t) => t.centro === centro && t.estado === 'enviada')).toBe(true)
    }
    expect(deHoy.every((t) => t.estado === 'enviada' || t.estado === 'borrador')).toBe(true)
  })

  it('las captura alguien del centro con un rol que puede, nunca quien aún no entra por primera vez', async () => {
    const nueva = PERSONAS_DEMO.find((p) => p.mustChangePassword)!
    const res = await base.db.query<{ malas: number }>(
      `select count(*)::int as malas
         from public.tareas_rutina t
         join public.plantillas_rutina p on p.id = t.plantilla_id
        where t.creado_por is null
           or not exists (
             select 1 from public.membresias m
              where m.persona_id = t.creado_por
                and (m.centro_id = t.centro_id or m.centro_id is null)
                and m.rol = any (p.roles_captura || array['responsable_centro', 'mvz']::public.rol_app[])
           )`,
    )
    expect(res.rows[0]?.malas).toBe(0)
    expect(tareas.some((t) => t.creado_por === nueva.id)).toBe(false)
  })

  it('cada quien ve las tareas de su centro con sus permisos por fila', async () => {
    const efrain = PERSONAS_DEMO.find((p) => p.email.startsWith('efrain.'))!
    const filas = await base.comoUsuario(efrain.id, (tx) =>
      tx.query<{ codigo: string }>(
        `select distinct c.codigo from public.tareas_rutina t join public.centros c on c.id = t.centro_id`,
      ),
    )
    expect(filas.rows.map((f) => f.codigo)).toEqual(['VER'])
  })

  it('deja los disparadores encendidos y no duplica si se corre otra vez', async () => {
    const modo = await base.db.query<{ modo: string }>(`select current_setting('session_replication_role') as modo`)
    expect(modo.rows[0]?.modo).toBe('origin')
    await generarDatosDemo(base.db, { hoy: HOY })
    expect(await leerTareas(base)).toHaveLength(tareas.length)
  })

  it('es determinista: misma fecha, mismos datos en otra base', async () => {
    const otra = await baseConDatos(HOY)
    try {
      // Los ids de centros y plantillas cambian de una base a otra: se compara lo demás.
      const resumen = (lista: FilaTareaDemo[]) =>
        lista.map((t) => [t.centro, t.codigo, t.fecha, t.area_id, t.parvada_id, t.estado, t.motivo_omision, t.creado_por, t.creado_en].join('|'))
      expect(resumen(await leerTareas(otra))).toEqual(resumen(tareas))
    } finally {
      await otra.cerrar()
    }
  })

  it.each([
    ['sábado', '2026-12-19'],
    ['domingo', '2026-12-20'],
  ])('no falla si hoy es %s', async (_dia, hoy) => {
    const otra = await baseConDatos(hoy)
    try {
      const lista = await leerTareas(otra)
      expect(lista.length).toBeGreaterThan(100)
      expect(lista.every((t) => t.id === t.id_base)).toBe(true)
      expect(lista.some((t) => t.fecha === hoy)).toBe(true)
    } finally {
      await otra.cerrar()
    }
  })
})
