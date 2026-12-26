/**
 * Administración · Rutinas (RF-ADM-02), de principio a fin: la app completa contra las migraciones, los permisos y las
 * funciones de verdad, sobre PGlite. Todo inventado.
 */
import { fireEvent, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { fechaConAnio, sumarDiasFecha } from '../src/lib/dominio/fechas'
import { dobleToque } from '../src/lib/dobleToque'
import { db } from '../src/lib/offline/db'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'
import { crearClienteFalso, crearSesionFalsa, membresia } from './apoyo/clienteFalso'
import { montarApp } from './apoyo/montar'

let base: BaseDemo
const LISTA = '/mando/administracion/rutinas'
const MANANA = sumarDiasFecha(fechaHoyMexico(), 1)
const enManana = `mañana, ${fechaConAnio(MANANA).replace(/ de \d{4}$/, '')}`

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true })
}, 120_000)
afterEach(cleanup)
afterAll(() => base?.cerrar())

async function entrar(quien: string, ruta: string) {
  cleanup()
  localStorage.clear()
  await Promise.all(db.tables.map((t) => t.clear()))
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email: `${quien}@ejemplo.test`, password: CONTRASENA_DEMO })
  if (error) throw new Error(error.message)
  const rpc = vi.spyOn(cliente, 'rpc')
  const { router } = montarApp(cliente as unknown as SupabaseClient, ruta)
  return { user: userEvent.setup(), cliente, rpc, router }
}
const admin = (ruta = LISTA) => entrar('ernesto.salinas', ruta)
const vigente = async (codigo: string) =>
  (await base.db.query<Record<string, unknown>>(`select version, nombre, centros, campos, vigente_desde::text as desde from public.plantillas_rutina where codigo = $1 and vigente`, [codigo])).rows[0]!
const amarillos = () => [...document.querySelectorAll('.bg-yema')].map((b) => b.textContent?.trim())
const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const guardado = () => screen.findByText('Borrador guardado', {}, { timeout: 5000 })
/** Un toque que no cuenta como el segundo de un doble toque. */
const respiro = () => new Promise((listo) => setTimeout(listo, dobleToque.espera + 20))

describe('la lista', () => {
  it('dice cómo va cada rutina, y las cerradas van sin enlace', async () => {
    await admin()
    expect(await screen.findByRole('link', { name: /Bitácora diaria de reproductoras.*Sin cambios/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /Limpieza y desinfección.*Cambió el / })).toBeVisible()
    expect(screen.getByRole('link', { name: /Cierre del centro.*Borrador sin publicar/ })).toBeVisible()
    expect(screen.getByText('Caja chica, plan semanal e informe semanal no se cambian aquí.')).toBeVisible()
    expect(within(screen.getByRole('list', { name: 'Rutinas' })).queryByText(/Caja chica|Plan semanal|Informe/)).toBeNull()
    expect(amarillos()).toEqual([])
  })

  it('sin la migración dice que todavía no está', async () => {
    const falso = crearClienteFalso({ sesion: crearSesionFalsa(), tablas: { membresias: [membresia('admin_app')] } })
    const from = falso.cliente.from.getMockImplementation()!
    falso.cliente.from.mockImplementation((tabla: string) => {
      const consulta = from(tabla)
      if (tabla === 'ediciones_plantilla') consulta.then = (bien) => Promise.resolve({ data: null, error: { code: 'PGRST205', message: 'no existe' } }).then(bien)
      return consulta
    })
    montarApp(falso.comoSupabase, LISTA)
    expect(await screen.findByText('Todavía no está disponible.')).toBeVisible()
  })

  it.each(['ramiro.castaneda', 'graciela.montiel', 'efrain.hernandez'])('%s no la ve', async (quien) => {
    const { router } = await entrar(quien, LISTA)
    await waitFor(() => expect(router.state.location.pathname).not.toBe(LISTA))
    expect(screen.queryByRole('link', { name: 'Rutinas' })).toBeNull()
  })
})

describe('cambiar una rutina', () => {
  it('se guarda solo, se ve como queda, se publica con su motivo y entra mañana', async () => {
    const { user, rpc, router } = await admin(`${LISTA}?rutina=R-10`)
    const titulo = await screen.findByRole('heading', { name: 'Limpieza y desinfección' })
    await waitFor(() => expect(titulo).toHaveFocus())
    expect(screen.getByText(/^Así la ven los centros desde el /)).toBeVisible()
    // Sin cambios no hay nada que ver ni publicar.
    expect(amarillos()).toEqual([])

    await user.clear(screen.getByLabelText('Título de la rutina'))
    await user.type(screen.getByLabelText('Título de la rutina'), 'Limpieza de casetas')
    await user.click(screen.getByRole('checkbox', { name: 'Miércoles' }))
    // Con cambios en pantalla ya no dice que así la ven los centros.
    expect(screen.queryByText(/^Así la ven los centros/)).toBeNull()
    await user.click(boton('Agregar pregunta'))
    const nueva = screen.getByRole('form', { name: 'Agregar pregunta' })
    expect(within(nueva).getByLabelText('¿Qué quieres preguntar?')).toHaveFocus()
    expect(within(nueva).getByText(/No pidas nombres, teléfonos ni dinero\./)).toBeVisible()
    await user.click(within(nueva).getByRole('button', { name: 'Agregar' }))
    expect(within(nueva).getByText('Escribe la pregunta.')).toBeVisible()
    await user.type(within(nueva).getByLabelText('¿Qué quieres preguntar?'), '¿Se revisó la bomba?')
    await user.selectOptions(within(nueva).getByLabelText('¿Cómo se contesta?'), 'Una opción')
    await user.type(within(nueva).getByLabelText(/^Opciones/), 'Sí funciona{enter}No funciona')
    // Un paso donde todo depende de otra respuesta no se ofrece; aquí los dos siempre salen.
    await user.selectOptions(within(nueva).getByLabelText('¿En qué paso va?'), 'Limpieza')
    await user.click(within(nueva).getByRole('button', { name: 'Agregar' }))
    expect(boton('Agregar pregunta')).toBeVisible()
    await guardado()
    expect(amarillos()).toEqual(['Ver cómo queda'])
    expect(screen.getByText('Tienes cambios sin publicar. Los centros todavía no los ven.')).toBeVisible()
    // Varias letras, pocos envíos.
    expect(rpc.mock.calls.filter(([f]) => f === 'guardar_borrador_plantilla').length).toBeLessThan(6)
    expect((await vigente('R-10')).version).toBe(101)

    await user.click(boton('Ver cómo queda'))
    expect(await screen.findByRole('heading', { name: 'Vista previa. No se guarda ni se envía nada.' })).toBeVisible()
    await screen.findByRole('button', { name: 'Siguiente' })
    expect(amarillos()).toEqual(['Siguiente'])
    expect(screen.getByRole('group', { name: /¿Se revisó la bomba\?/ })).toBeVisible()
    await user.click(boton(/^Salir de la vista previa/))

    await user.click(await screen.findByRole('button', { name: 'Publicar' }))
    expect(await screen.findByRole('heading', { name: /^Publicar Limpieza/ })).toHaveFocus()
    expect(within(screen.getByRole('region', { name: 'Qué cambia' })).getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Título: antes “Limpieza y desinfección”, ahora “Limpieza de casetas”',
      'Ahora toca: lunes, miércoles y viernes',
      'Pregunta nueva: “¿Se revisó la bomba?”, opcional',
    ])
    expect(screen.getByText(new RegExp(`^Entra ${enManana}\\. Cada celular la toma`))).toBeVisible()
    expect(amarillos()).toEqual(['Publicar'])
    await user.click(boton('Publicar'))
    expect(screen.getByText('Escribe por qué lo cambias.')).toBeVisible()
    expect(screen.getByLabelText('¿Por qué lo cambias?')).toHaveFocus()
    await user.type(screen.getByLabelText('¿Por qué lo cambias?'), 'La bomba falló (inventado)')
    await user.click(boton('Publicar'))
    expect(await screen.findByText(`Publicada. Entra ${enManana}.`)).toBeVisible()
    expect(router.state.location.search).toBe('?rutina=R-10')
    expect(await screen.findByText(`Entra ${enManana}. Hoy los centros usan la anterior.`)).toBeVisible()
    expect(await vigente('R-10')).toMatchObject({ version: 102, nombre: 'Limpieza de casetas', desde: MANANA })
  }, 60_000)

  it('regresa a una versión desde el historial, y con un borrador abierto primero lo pide resolver', async () => {
    const { user } = await admin(`${LISTA}?rutina=R-10`)
    await user.click(await screen.findByRole('button', { name: 'Historial' }))
    expect(await screen.findByText('La bomba falló (inventado)')).toBeVisible()
    expect(screen.getByText('Versión original 1', { selector: 'p' })).toBeVisible()
    const regresar = screen.getAllByRole('button', { name: /^Regresar a esta/ })
    // La de hoy no se ofrece.
    expect(regresar).toHaveLength(3)
    await user.click(regresar[0]!)
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/¿Regresar a la versión del .*Se publica como un cambio nuevo\./)
    await respiro()
    await user.click(boton('Sí, regresar'))
    expect(await screen.findByRole('heading', { name: /^Publicar / })).toBeVisible()
    // Los días y los centros son los que se usan hoy: puede entrar hoy.
    expect(screen.getByText(/^Entra hoy\. /)).toBeVisible()
    await user.click(boton('Volver a la rutina'))
    await user.click(await screen.findByRole('button', { name: 'Historial' }))
    await user.click((await screen.findAllByRole('button', { name: /^Regresar a esta/ }))[1]!)
    expect(screen.getByText('Primero publica o descarta tu borrador.')).toBeVisible()
    // Al publicarla vuelve la de antes, desde hoy.
    await user.click(boton('Publicar'))
    await user.type(await screen.findByLabelText('¿Por qué lo cambias?'), 'Se regresa (inventado)')
    await user.click(boton('Publicar'))
    expect(await screen.findByText('Publicada. Entra hoy.')).toBeVisible()
    expect(await vigente('R-10')).toMatchObject({ version: 103, nombre: 'Limpieza y desinfección', desde: fechaHoyMexico() })
  }, 60_000)

  it('las respuestas a las preguntas nuevas, con su centro y su fecha', async () => {
    const { user } = await admin(`${LISTA}?rutina=R-10`)
    await user.click(await screen.findByRole('button', { name: 'Respuestas' }))
    const lista = await screen.findByRole('list', { name: '¿Se lavaron los bebederos?' })
    expect(within(lista).getAllByRole('listitem')[0]).toHaveTextContent(/^(Sí|No)(CIIDENNA|Centro) /)
    await user.click(boton('Ver más antiguas'))
    expect(await screen.findByText('Últimos 60 días.')).toBeVisible()
  }, 60_000)

  it('lo cerrado se ve con su porqué, y lo que usan los indicadores se avisa', async () => {
    const { user } = await admin(`${LISTA}?rutina=R-01`)
    expect(await screen.findByText('Los días no se cambian: los indicadores cuentan esta rutina todos los días.')).toBeVisible()
    expect(screen.queryByRole('checkbox', { name: 'Lunes' })).toBeNull()
    await user.click(boton(/^Hembras muertas/))
    expect(screen.getByText('Esta respuesta se usa en los indicadores. Cambia las palabras, no lo que se pregunta.')).toBeVisible()
    expect(screen.getByText('Texto original: Hembras muertas')).toBeVisible()
    for (const name of ['Subir', 'Bajar', 'No mostrar']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: '¿Es obligatoria?' })).toBeNull()
    expect(screen.getAllByText('La calcula la app').length).toBeGreaterThan(0)
  }, 60_000)

  it('con teclado: subir, bajar, dejar de mostrar y volver a mostrar conservan el foco', async () => {
    const { user } = await admin(`${LISTA}?rutina=R-10`)
    const enOrden = () => within(screen.getByRole('list', { name: 'Preguntas de Limpieza' })).getAllByRole('button', { expanded: false }).map((b) => b.textContent)
    const producto = await screen.findByRole('button', { name: /^Producto usado/ })
    producto.focus()
    await user.keyboard('{Enter}')
    boton('Subir').focus()
    await user.keyboard('{Enter}')
    expect(boton('Subir')).toHaveFocus()
    expect(screen.getByText(/^Quedó en el lugar 3 de /)).toBeInTheDocument()
    await user.keyboard('{Enter}')
    // Ya no puede subir más: el área va primero. El foco pasa a «Bajar».
    expect(boton('Subir')).toBeDisabled()
    expect(boton('Bajar')).toHaveFocus()
    await user.click(boton('No mostrar'))
    expect(screen.getByRole('heading', { name: 'Preguntas' })).toHaveFocus()
    expect(enOrden().join()).not.toContain('Producto usado')
    await user.click(boton('Mostrar Producto usado'))
    expect(enOrden().join()).toContain('Producto usado')
    await guardado()
    await user.click(boton('Descartar borrador'))
    await respiro()
    await user.click(boton('Sí, descartar'))
    expect(await screen.findByText('Borrador descartado.')).toBeVisible()
    expect(amarillos()).toEqual([])
  }, 60_000)
})

describe('cuando algo falla al guardar', () => {
  it('sin señal lo dice y conserva lo escrito; al volver se guarda solo', async () => {
    const { user, rpc } = await admin(`${LISTA}?rutina=R-05`)
    const titulo = await screen.findByLabelText('Título de la rutina')
    rpc.mockImplementation((async () => ({ data: null, error: { status: 0, message: 'Failed to fetch' } })) as never)
    await user.type(titulo, ' de prueba')
    expect(await screen.findByText('Necesitas señal para guardar. Lo que escribiste sigue aquí.', {}, { timeout: 5000 })).toBeVisible()
    expect(titulo).toHaveValue('Vacunación de prueba')
    // Con algo sin guardar no se pasa a la vista previa.
    await user.click(boton('Ver cómo queda'))
    expect(screen.queryByText(/^Vista previa/)).toBeNull()
    rpc.mockRestore()
    window.dispatchEvent(new Event('online'))
    await guardado()
  }, 60_000)

  it('si la respuesta se pierde, el siguiente guardado no parece de otra persona', async () => {
    const { user, rpc, cliente } = await admin(`${LISTA}?rutina=R-05`)
    const titulo = await screen.findByLabelText('Título de la rutina')
    rpc.mockRestore()
    const suyo = cliente.rpc.bind(cliente)
    const perdido = vi.spyOn(cliente, 'rpc').mockImplementationOnce((async (...x: Parameters<typeof suyo>) => {
      await suyo(...x)
      return { data: null, error: { status: 0, message: 'Failed to fetch' } }
    }) as never)
    await user.type(titulo, ' uno')
    await screen.findByText(/^Necesitas señal para guardar/, {}, { timeout: 5000 })
    await user.type(titulo, ' dos')
    await guardado()
    expect(perdido).toHaveBeenCalled()
    expect(titulo).toHaveValue('Vacunación de prueba uno dos')
  }, 60_000)

  it('un texto con dinero no se guarda, y dice por qué', async () => {
    const { user } = await admin(`${LISTA}?rutina=R-05`)
    await user.type(await screen.findByLabelText('Título de la rutina'), ' y su costo')
    expect(await screen.findByText(/dinero/i, {}, { timeout: 5000 })).toBeVisible()
  }, 60_000)

  it('si otra persona cambió el borrador se puede volver a cargar, y si ya publicó se descarta', async () => {
    const { user } = await admin(`${LISTA}?rutina=R-05`)
    const titulo = await screen.findByLabelText('Título de la rutina')
    await base.db.exec(`update public.ediciones_plantilla set actualizado_en = now() + interval '1 second' where codigo = 'R-05' and estado = 'borrador'`)
    await user.type(titulo, ' tres')
    expect(await screen.findByText('Otra persona cambió este borrador. Vuelve a abrirlo.', {}, { timeout: 5000 })).toBeVisible()
    await user.click(boton('Volver a cargar'))
    await waitFor(() => expect(screen.getByLabelText('Título de la rutina')).toHaveValue('Vacunación de prueba uno dos'))
  }, 60_000)
})

describe('Dirección', () => {
  it('ve la rutina, el borrador y la vista previa, sin poder cambiar nada', async () => {
    const { user } = await entrar('lucia.ortega', `${LISTA}?rutina=R-19`)
    expect(await screen.findByText('Hay cambios sin publicar. Los centros todavía no los ven.')).toBeVisible()
    expect(screen.getByText('Focos fundidos')).toBeVisible()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
    for (const name of ['Publicar', 'Descartar borrador', 'Agregar pregunta']) expect(screen.queryByRole('button', { name })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Historial' }))
    expect(await screen.findByText('Versión original 2', { selector: 'p' })).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Regresar/ })).toBeNull()
    await user.click(boton('Ver cómo queda'))
    expect(await screen.findByText(/Focos fundidos/)).toBeVisible()
  }, 60_000)
})

describe('la vista previa', () => {
  const ABIERTAS = ['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-07', 'R-08', 'R-10', 'R-14', 'R-15', 'R-16', 'R-19', 'R-24', 'R-26', 'R-27']

  it.each(ABIERTAS)('%s se recorre completa sin llenar, y no guarda ni manda nada', async (codigo) => {
    // Un borrador igual a la vigente: lo que se dibuja es la rutina tal cual.
    const fila = (await base.db.query<{ id: string }>(`select id from public.plantillas_rutina where codigo = $1 and vigente`, [codigo])).rows[0]!
    await base.db.exec(`
      update public.ediciones_plantilla set estado = 'descartada' where codigo = '${codigo}' and estado = 'borrador';
      insert into public.ediciones_plantilla (codigo, base_id, contenido, plantilla)
      select codigo, id, '{}', jsonb_build_object('nombre', nombre, 'centros', to_jsonb(centros), 'frecuencia', frecuencia, 'frecuencia_texto', frecuencia_texto, 'campos', campos)
        from public.plantillas_rutina where id = '${fila.id}'`)
    const escritos = vi.spyOn(db.capturas, 'put')
    const { user, rpc, cliente } = await admin(`${LISTA}?rutina=${codigo}&paso=vista`)
    await screen.findByText('Vista previa. No se guarda ni se envía nada.')
    // Lo que se elige o se escribe tampoco se guarda.
    const opcion = (await screen.findByRole('button', { name: 'Siguiente' })).closest('form')!.querySelector<HTMLInputElement>('input[type=radio]')
    rpc.mockClear()
    const from = vi.spyOn(cliente, 'from')
    if (opcion) await user.click(opcion)
    let toques = 0
    while (!screen.queryByText('Así queda.')) {
      expect(++toques).toBeLessThan(40)
      expect(amarillos()).toHaveLength(1)
      await respiro()
      await user.click(document.querySelector<HTMLButtonElement>('[data-accion-paso] button')!)
      expect(document.querySelectorAll('input[type=file]')).toHaveLength(0)
    }
    expect(amarillos()).toEqual(['Revisar y publicar'])
    expect(screen.getByText('Así queda.')).toHaveFocus()
    expect([await db.capturas.count(), await db.fotos.count(), await db.cola.count()]).toEqual([0, 0, 0])
    expect(escritos).not.toHaveBeenCalled()
    expect(rpc.mock.calls.map(([f]) => f).filter((f) => !f.startsWith('mi'))).toEqual([])
    expect(from.mock.calls.map(([t]) => t).filter((t) => /captura|tarea|foto/.test(String(t)))).toEqual([])
    escritos.mockRestore()
  }, 60_000)
})

describe('una fecha imposible en la vista previa', () => {
  it('llega al resumen tal como se escribió, sin tirar la pantalla', async () => {
    await base.db.exec(`
      update public.ediciones_plantilla set estado = 'descartada' where codigo = 'R-27' and estado = 'borrador';
      insert into public.ediciones_plantilla (codigo, base_id, contenido, plantilla)
      select codigo, id, '{}', jsonb_build_object('nombre', nombre, 'centros', to_jsonb(centros), 'frecuencia', frecuencia, 'frecuencia_texto', frecuencia_texto, 'campos', campos)
        from public.plantillas_rutina where codigo = 'R-27' and vigente`)
    const { user } = await admin(`${LISTA}?rutina=R-27&paso=vista`)
    await screen.findByText('Vista previa. No se guarda ni se envía nada.')
    let puesta = false
    for (let i = 0; i < 40 && !screen.queryByRole('heading', { name: /Revisa y envía/ }); i++) {
      // La fecha solo sale al decir que se aplaza.
      const aplazar = screen.queryByRole('radio', { name: /aplaz/i })
      if (aplazar && !puesta) await user.click(aplazar)
      const fecha = [...document.querySelectorAll<HTMLInputElement>('input[type=date]')].at(-1)
      if (fecha && !puesta) {
        fireEvent.change(fecha, { target: { value: '20270-04-01' } })
        puesta = fecha.value === '20270-04-01'
      }
      await respiro()
      await user.click(document.querySelector<HTMLButtonElement>('[data-accion-paso] button')!)
    }
    expect(puesta).toBe(true)
    expect(screen.getByRole('heading', { name: /Revisa y envía/ })).toBeVisible()
    expect(screen.getByText('20270-04-01')).toBeVisible()
  }, 60_000)
})

describe('las respuestas de una pregunta que cambió de palabras', () => {
  it('cada una sale con la pregunta y las opciones de su día', async () => {
    const HOY = fechaHoyMexico()
    const pregunta = (etiqueta: string, a: string, b: string) => ({ id: 'extra_9', etiqueta, tipo: 'opcion', paso: 'Revisión', opciones: [{ valor: 'extra_1', etiqueta: a }, { valor: 'extra_2', etiqueta: b }] })
    const original = (await base.db.query<{ id: string; version: number }>(`select id, version from public.plantillas_rutina where codigo = 'R-26' and version <= 100 order by version desc limit 1`)).rows[0]!
    const publicar = async (version: number, campo: object) =>
      (await base.db.query<{ id: string; version: number }>(
        `insert into public.plantillas_rutina (codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase, vigente_desde, anterior_id)
         select codigo, $2, false, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos || $3::text::jsonb, validaciones, foto, sop, indicador, fase, $4::date, id
           from public.plantillas_rutina where id = $1 returning id, version`,
        [original.id, version, JSON.stringify([campo]), HOY],
      )).rows[0]!
    const primera = await publicar(901, pregunta('¿Cómo está el agua?', 'Bien', 'Mal'))
    const alReves = await publicar(902, pregunta('¿Cómo está el agua?', 'Mal', 'Bien'))
    const otra = await publicar(903, pregunta('¿Falta agua?', 'Sí falta', 'No falta'))
    // La última se juntó con la de otro celular que tenía la versión sin la pregunta.
    for (const [dias, v, valor] of [[0, otra, 'extra_1'], [-1, alReves, 'extra_1'], [-2, primera, 'extra_1'], [-3, original, 'extra_2']] as const) {
      await base.db.query(
        `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, fecha, datos, capturado_en)
         select gen_random_uuid(), id, $1, $2, $3::date, jsonb_build_object('extra_9', $4::text), now() from public.centros where codigo = 'VER'`,
        [v.id, v.version, sumarDiasFecha(HOY, dias), valor],
      )
    }
    await base.db.exec(`update public.ediciones_plantilla set estado = 'descartada' where codigo = 'R-26' and estado = 'borrador'`)
    const { user } = await admin(`${LISTA}?rutina=R-26`)
    await user.click(await screen.findByRole('button', { name: 'Respuestas' }))
    const titulos = async (name: string) => within(await screen.findByRole('list', { name })).getAllByRole('listitem').map((x) => x.textContent?.replace(/(CIIDENNA|Centro) .*/, ''))
    expect(await titulos('¿Falta agua?')).toEqual(['Sí falta'])
    expect(await titulos('¿Cómo está el agua?')).toEqual(['Mal', 'Bien', 'Mal'])
  }, 60_000)
})
