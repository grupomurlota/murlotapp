// @vitest-environment node
/**
 * La Edge Function `admin-usuarios` tal como está (index.ts), con `Deno` y el cliente de Supabase de
 * mentira: qué pide, en qué orden y qué contesta al entregar una contraseña temporal. Datos inventados.
 */
import { vi } from 'vitest'

const YO = '00000000-0000-4000-8000-0000000000a0'
const PERSONA = '00000000-0000-4000-8000-0000000000a1'
const NUEVA = '00000000-0000-4000-8000-0000000000a2'

type Respuesta = { data: unknown; error: { code?: string; message?: string } | null }
const si: Respuesta = { data: true, error: null }
const no: Respuesta = { data: false, error: null }
const sinRespuesta: Respuesta = { data: null, error: { code: '', message: 'TypeError: fetch failed' } }

const falso = vi.hoisted(() => ({
  llamadas: [] as string[],
  contrasenas: [] as string[],
  /** Respuestas de `puedo_administrar_cuenta`, en orden; agotadas, responde la última. */
  puedo: [] as unknown[],
  esAdmin: null as unknown,
  crearCliente: null as unknown,
  /** Qué llamada de cada operación de la llave de servicio falla (1 = la primera). */
  falla: {} as Record<string, number>,
  veces: {} as Record<string, number>,
  /** El error con que falla; sin él, uno que solo trae mensaje. */
  error: null as unknown,
}))

vi.mock('npm:@supabase/supabase-js@2', () => ({
  createClient: (_url: string, llave: string) => {
    const quien = llave === 'llave-servicio' ? 'servicio' : 'persona'
    const anotar = (texto: string) => void falso.llamadas.push(`${quien} ${texto}`)
    const resultado = (nombre: string) => {
      const vez = (falso.veces[nombre] = (falso.veces[nombre] ?? 0) + 1)
      return { data: null, error: falso.falla[nombre] === vez ? (falso.error ?? { message: `falló ${nombre}` }) : null }
    }
    return {
      auth: {
        getUser: async () => ({ data: { user: { id: YO } } }),
        admin: {
          createUser: async (datos: { password: string }) => {
            anotar('createUser')
            falso.contrasenas.push(datos.password)
            const { error } = resultado('createUser')
            return { data: { user: error ? null : { id: NUEVA } }, error }
          },
          updateUserById: async (id: string, datos: { password?: string }) => {
            anotar(`updateUserById ${id}`)
            if (datos.password) falso.contrasenas.push(datos.password)
            return resultado('updateUserById')
          },
          deleteUser: async (id: string) => {
            anotar(`deleteUser ${id}`)
            return resultado('deleteUser')
          },
        },
      },
      rpc: async (funcion: string, args?: { persona?: string; usuario?: string }) => {
        const id = args?.persona ?? args?.usuario
        anotar(id ? `${funcion} ${id}` : funcion)
        if (funcion === 'puedo_administrar_cuenta') return falso.puedo.length > 1 ? falso.puedo.shift() : falso.puedo[0]
        if (funcion === 'es_admin_app') return falso.esAdmin
        if (funcion === 'puedo_crear_cliente') return falso.crearCliente
        if (funcion === 'tengo_rol_de_red') return { data: false, error: null }
        return resultado(funcion)
      },
      from: (tabla: string) => ({
        insert: async () => {
          anotar(`insert ${tabla}`)
          return resultado(`insert ${tabla}`)
        },
        update: () => ({ eq: (_c: string, id: string) => ({ select: async () => ({ data: [{ id }], error: null }) }) }),
      }),
    }
  },
}))

let atender: (req: Request) => Promise<Response>
const registro = vi.fn()

beforeAll(async () => {
  const entorno: Record<string, string> = { SUPABASE_URL: 'http://base.test', SUPABASE_ANON_KEY: 'llave-publica', SUPABASE_SERVICE_ROLE_KEY: 'llave-servicio' }
  vi.stubGlobal('Deno', { env: { get: (n: string) => entorno[n] }, serve: (h: typeof atender) => void (atender = h) })
  // Se carga con glob para que `tsc -b` no revise aquí un archivo de Deno.
  await Object.values(import.meta.glob('../supabase/functions/admin-usuarios/index.ts'))[0]!()
})

afterAll(() => vi.unstubAllGlobals())

beforeEach(() => {
  Object.assign(falso, { llamadas: [], contrasenas: [], puedo: [si], esAdmin: si, crearCliente: si, falla: {}, veces: {}, error: null })
  registro.mockClear()
  vi.spyOn(console, 'error').mockImplementation(registro)
})

afterEach(() => vi.restoreAllMocks())

async function pedir(cuerpo: Record<string, unknown>) {
  const r = await atender(new Request('http://base.test/admin-usuarios', { method: 'POST', body: JSON.stringify(cuerpo) }))
  return { status: r.status, texto: await r.text() }
}

const restablecer = () => pedir({ accion: 'restablecer', persona_id: PERSONA })
const crear = () =>
  pedir({ accion: 'crear', usuario: 'nueva@ejemplo.test', nombre: 'Persona Prueba', membresias: [{ rol: 'mvz', centro_id: null }] })

/** Ni la respuesta ni el registro llevan alguna de las contraseñas generadas. */
function sinContrasenas(texto: string) {
  const todo = texto + registro.mock.calls.flat().map((v) => (v instanceof Error ? v.message : JSON.stringify(v))).join(' ')
  expect(falso.contrasenas.length).toBeGreaterThan(0)
  for (const c of falso.contrasenas) expect(todo).not.toContain(c)
}

const CASOS = [
  {
    nombre: 'restablecer',
    pedirlo: restablecer,
    id: PERSONA,
    antes: ['persona es_admin_app', `persona puedo_administrar_cuenta ${PERSONA}`, `servicio updateUserById ${PERSONA}`, `servicio exigir_cambio_de_contrasena ${PERSONA}`],
    sinPermiso: 'La contraseña de esta cuenta cambió, pero ya no puedes administrarla. Pide a Dirección que le dé una contraseña temporal nueva.',
    sinConfirmar: 'La contraseña cambió, pero no se pudo confirmar tu permiso. Vuelve a tocar «Nueva contraseña temporal».',
    /** Respuestas previas a la segunda pregunta. */
    previas: [si],
    sinMarca: 'La contraseña cambió, pero no se pudo marcar como temporal y no se entregó. Vuelve a tocar «Nueva contraseña temporal».',
    vezAlAnular: { updateUserById: 2, exigir_cambio_de_contrasena: 2 },
  },
  {
    nombre: 'crear',
    pedirlo: crear,
    id: NUEVA,
    antes: ['persona es_admin_app', 'persona tengo_rol_de_red', 'servicio createUser', 'persona insert personas', `persona guardar_membresias ${NUEVA}`, `servicio exigir_cambio_de_contrasena ${NUEVA}`],
    sinPermiso: 'La cuenta se creó, pero no se pudo entregar su contraseña. Pide a Dirección que le dé una contraseña temporal nueva.',
    sinConfirmar: 'La cuenta se creó, pero no se pudo entregar su contraseña. Búscala en la lista y toca «Nueva contraseña temporal».',
    previas: [] as Respuesta[],
    sinMarca: 'La cuenta se creó, pero no se pudo entregar su contraseña. Búscala en la lista y toca «Nueva contraseña temporal».',
    vezAlAnular: { updateUserById: 1, exigir_cambio_de_contrasena: 2 },
  },
]

describe.each(CASOS)('$nombre: la contraseña temporal', ({ pedirlo, id, antes, sinPermiso, sinConfirmar, sinMarca, previas, vezAlAnular }) => {
  const anulacion = [`servicio updateUserById ${id}`, `servicio exigir_cambio_de_contrasena ${id}`]
  const pregunta = `persona puedo_administrar_cuenta ${id}`

  it('con «sí» se entrega, después de marcarla y volver a preguntar', async () => {
    const r = await pedirlo()
    expect(r.status).toBe(200)
    expect(JSON.parse(r.texto).contrasena_temporal).toBe(falso.contrasenas[0])
    expect(falso.llamadas).toEqual([...antes, pregunta])
  })

  it('con «no» se cambia y se vuelve a marcar; 403 sin contraseña', async () => {
    falso.puedo = [...previas, no]
    const r = await pedirlo()
    expect([r.status, JSON.parse(r.texto)]).toEqual([403, { error: sinPermiso }])
    expect(falso.llamadas).toEqual([...antes, pregunta, ...anulacion])
    expect(new Set(falso.contrasenas).size).toBe(2)
    sinContrasenas(r.texto)
  })

  it('si no se puede preguntar, reintenta una vez, la cambia, registra y responde 500', async () => {
    falso.puedo = [...previas, sinRespuesta]
    const r = await pedirlo()
    expect([r.status, JSON.parse(r.texto)]).toEqual([500, { error: sinConfirmar }])
    expect(falso.llamadas).toEqual([...antes, pregunta, pregunta, ...anulacion])
    expect(registro).toHaveBeenCalledWith('admin-usuarios', { code: '', message: 'TypeError: fetch failed' })
    sinContrasenas(r.texto)
  })

  it('si falla la marca, cambia la contraseña y responde 500 con lo que pasó', async () => {
    falso.falla = { exigir_cambio_de_contrasena: 1 }
    const r = await pedirlo()
    expect([r.status, JSON.parse(r.texto)]).toEqual([500, { error: sinMarca }])
    expect(falso.llamadas).toEqual([...antes, ...anulacion])
    expect(new Set(falso.contrasenas).size).toBe(2)
    expect(registro).toHaveBeenCalledWith('admin-usuarios', { message: 'falló exigir_cambio_de_contrasena' })
    sinContrasenas(r.texto)
  })

  it('si el reintento responde «sí», se entrega', async () => {
    falso.puedo = [...previas, sinRespuesta, si]
    const r = await pedirlo()
    expect(r.status).toBe(200)
    expect(falso.llamadas).toEqual([...antes, pregunta, pregunta])
  })

  it.each(['updateUserById', 'exigir_cambio_de_contrasena'] as const)('si al anular falla %s, se registra con el id y la respuesta no cambia', async (paso) => {
    falso.puedo = [...previas, no]
    falso.falla = { [paso]: vezAlAnular[paso] }
    const r = await pedirlo()
    expect([r.status, JSON.parse(r.texto)]).toEqual([403, { error: sinPermiso }])
    expect(registro).toHaveBeenCalledWith('admin-usuarios: no se pudo anular la contraseña temporal', id, { message: `falló ${paso}` })
    sinContrasenas(r.texto)
  })
})

it('si no se puede preguntar quién llama, responde 500, lo registra y no toca nada', async () => {
  falso.esAdmin = sinRespuesta
  const r = await restablecer()
  expect([r.status, JSON.parse(r.texto)]).toEqual([500, { error: 'No se pudo completar. Inténtalo de nuevo.' }])
  expect(falso.llamadas).toEqual(['persona es_admin_app'])
  expect(registro).toHaveBeenCalledWith('admin-usuarios', { code: '', message: 'TypeError: fetch failed' })
})

describe('cuando Auth no contesta bien', () => {
  const DUDOSOS = [
    ['se puede reintentar', { name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' }],
    ['contesta 500', { name: 'AuthApiError', status: 500, message: 'error' }],
    ['contesta algo que no se entiende', { name: 'AuthUnknownError', message: 'error' }],
  ] as const

  it.each(DUDOSOS)('al cambiar la contraseña, si %s, admite la duda', async (_caso, error) => {
    falso.falla = { updateUserById: 1 }
    falso.error = error
    const r = await restablecer()
    expect([r.status, JSON.parse(r.texto)]).toEqual([500, { error: 'No supimos si la contraseña cambió. La anterior puede ya no servir: vuelve a tocar «Nueva contraseña temporal».' }])
    expect(registro).toHaveBeenCalledWith('admin-usuarios', error)
    sinContrasenas(r.texto)
  })

  it.each(DUDOSOS)('al crear la cuenta, si %s, admite la duda', async (_caso, error) => {
    falso.falla = { createUser: 1 }
    falso.error = error
    const r = await crear()
    expect([r.status, JSON.parse(r.texto)]).toEqual([500, { error: 'Quizá la cuenta sí se creó: búscala en la lista antes de repetir.' }])
    sinContrasenas(r.texto)
  })

  it('un rechazo claro sigue como antes', async () => {
    falso.falla = { updateUserById: 1, createUser: 1 }
    falso.error = { name: 'AuthApiError', status: 422, message: 'weak password' }
    expect(JSON.parse((await restablecer()).texto)).toEqual({ error: 'No se pudo completar. Inténtalo de nuevo.' })
    expect(JSON.parse((await crear()).texto)).toEqual({ error: 'No se pudo crear la cuenta.' })
  })

  it.each([
    ['desactivar', 'La cuenta quedó desactivada en la lista, pero falta bloquear su entrada. Toca «Reintentar el bloqueo».'],
    ['reactivar', 'La cuenta quedó activa en la lista, pero falta desbloquear su entrada: todavía no puede entrar. Toca «Reintentar el desbloqueo».'],
  ])('%s: si falla el bloqueo después de cambiar la persona, dice qué falta', async (accion, texto) => {
    falso.falla = { updateUserById: 1 }
    const r = await pedir({ accion, persona_id: PERSONA })
    expect([r.status, JSON.parse(r.texto)]).toEqual([500, { error: texto }])
    expect(registro).toHaveBeenCalledWith('admin-usuarios', { message: 'falló updateUserById' })
    expect((await pedir({ accion, persona_id: PERSONA })).status).toBe(200)
  })
})

describe('crear_cliente (RF-POR-02)', () => {
  const crearCliente = (usuario = 'cliente@ejemplo.test') =>
    pedir({ accion: 'crear_cliente', usuario, nombre: 'Cliente Prueba', organizacion_id: '00000000-0000-4000-8000-0000000000b1', rol: 'cliente_usuario' })
  const alta = ['persona es_admin_app', 'persona puedo_crear_cliente', 'servicio createUser', 'persona insert personas', 'persona insert membresias']

  it('pregunta a la base, da el rol con la sesión de quien administra y entrega la contraseña', async () => {
    const r = await crearCliente()
    expect([r.status, JSON.parse(r.texto)]).toEqual([200, { persona_id: NUEVA, usuario: 'cliente@ejemplo.test', contrasena_temporal: falso.contrasenas[0] }])
    expect(falso.llamadas).toEqual([...alta, `servicio exigir_cambio_de_contrasena ${NUEVA}`, `persona puedo_administrar_cuenta ${NUEVA}`])
  })

  it('con «no» de la base, o con un correo del equipo, no crea ninguna cuenta', async () => {
    falso.crearCliente = no
    expect((await crearCliente()).status).toBe(403)
    expect((await crearCliente('cliente@equipo.grupomurlota.com')).status).toBe(400)
    expect(falso.llamadas).not.toContain('servicio createUser')
  })

  it('si falla el rol, deshace el alta', async () => {
    falso.falla = { 'insert membresias': 1 }
    const r = await crearCliente()
    expect(r.status).toBe(500)
    expect(falso.llamadas).toEqual([...alta, `servicio deshacer_alta ${NUEVA}`, `servicio deleteUser ${NUEVA}`])
    sinContrasenas(r.texto)
  })
})
