// @vitest-environment node
/** Piezas que comparten las Edge Functions y la app: llaves, lectura por páginas y cuentas reservadas. */
import { llavePublica, llaveServicio } from '../supabase/functions/_shared/llaves'
import { FILAS_POR_PAGINA, leerTodo } from '../supabase/functions/_shared/paginas'
import { vi } from 'vitest'
import {
  ErrorSolicitud,
  ROLES_RESERVADOS,
  errorDeBase,
  exigirPoderEntregar,
  exigirPoderAdministrar,
  guardarMembresias,
  guardarPersona,
  preguntarALaBase,
  revisarRolesPedidos,
  validarSolicitud,
} from '../supabase/functions/_shared/usuarios'

const de = (v: Record<string, string>) => (n: string) => v[n]

describe('llaves de Supabase', () => {
  it('usa las nuevas y deja las anteriores de respaldo', () => {
    const nuevas = { SUPABASE_PUBLISHABLE_KEYS: '{"default":"pub-nueva"}', SUPABASE_SECRET_KEYS: '{"default":"sec-nueva"}' }
    const viejas = { SUPABASE_ANON_KEY: 'pub-vieja', SUPABASE_SERVICE_ROLE_KEY: 'sec-vieja' }
    expect([llavePublica(de({ ...viejas, ...nuevas })), llaveServicio(de({ ...viejas, ...nuevas }))]).toEqual(['pub-nueva', 'sec-nueva'])
    expect([llavePublica(de(viejas)), llaveServicio(de(viejas))]).toEqual(['pub-vieja', 'sec-vieja'])
    for (const roto of ['', '{}', 'null', 'no es json', '{"default":""}']) expect(llaveServicio(de({ ...viejas, SUPABASE_SECRET_KEYS: roto }))).toBe('sec-vieja')
    expect(llaveServicio(de({}))).toBeUndefined()
  })
})

describe('lectura por páginas', () => {
  it('junta todas las filas aunque el servidor corte en 1000', async () => {
    for (const total of [0, 1, FILAS_POR_PAGINA, FILAS_POR_PAGINA * 2 + 1]) {
      const base = Array.from({ length: total }, (_, i) => i)
      const filas = await leerTodo<number>(async (desde, hasta) => ({ data: base.slice(desde, hasta + 1).slice(0, 1000), error: null }))
      expect(filas).toEqual(base)
    }
  })

  it('un error a media lectura no regresa datos incompletos', async () => {
    const pagina = async (desde: number) => (desde === 0 ? { data: Array(FILAS_POR_PAGINA).fill(0), error: null } : { data: null, error: new Error('sin señal') })
    await expect(leerTodo(pagina)).rejects.toThrow('sin señal')
  })
})

const PERSONA = '11111111-1111-4111-8111-111111111111'
const CENTRO = '22222222-2222-4222-8222-222222222222'

/** Lo que lanza fn, para revisar su código y su mensaje. */
async function falla(fn: () => unknown): Promise<ErrorSolicitud> {
  try {
    await fn()
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorSolicitud)
    return e as ErrorSolicitud
  }
  throw new Error('Se esperaba un error')
}

describe('roles reservados', () => {
  it('sin Dirección de red no se crean cuentas con esos roles', () => {
    expect(ROLES_RESERVADOS).toEqual(['direccion', 'administracion', 'admin_app'])
    for (const rol of ['direccion', 'administracion', 'admin_app'] as const) {
      expect(() => revisarRolesPedidos(false, [{ rol, centro_id: null }])).toThrow(/solo los asigna Dirección/)
      expect(() => revisarRolesPedidos(true, [{ rol, centro_id: null }])).not.toThrow()
    }
    expect(() => revisarRolesPedidos(false, [{ rol: 'mvz', centro_id: null }])).not.toThrow()
  })
})

describe('solicitud de cambio de roles', () => {
  const pedir = (extra: Record<string, unknown>) =>
    validarSolicitud({ accion: 'membresias', persona_id: PERSONA, membresias: [{ rol: 'campo', centro_id: CENTRO }], ...extra })

  it('«mostradas» que no viene llega como nulo, para que la base pida actualizar la app', () => {
    expect(pedir({})).toMatchObject({ mostradas: null })
    expect(pedir({ mostradas: null })).toMatchObject({ mostradas: null })
  })

  it('de «mostradas» solo se revisa la forma: acepta lista vacía, repetidos y roles que ya no se pueden dar así', () => {
    expect(pedir({ mostradas: [] })).toMatchObject({ mostradas: [] })
    const campo = { rol: 'campo', centro_id: CENTRO }
    const adminConCentro = { rol: 'admin_app', centro_id: CENTRO }
    expect(pedir({ mostradas: [campo, campo, adminConCentro] })).toMatchObject({ mostradas: [campo, campo, adminConCentro] })
    for (const mal of ['campo', {}, [null], ['campo'], [{ centro_id: CENTRO }], [{ rol: 'campo' }], [{ rol: 'campo', centro_id: 'x' }]]) {
      expect(() => pedir({ mostradas: mal }), JSON.stringify(mal)).toThrow(ErrorSolicitud)
    }
  })

  it('admin_app no lleva centro, y un rol sin la clave del centro no vale como toda la red', () => {
    expect(() => pedir({ membresias: [{ rol: 'admin_app', centro_id: CENTRO }] })).toThrow(/toda la red/)
    expect(() => pedir({ membresias: [{ rol: 'mvz' }] })).toThrow(/centro que no es válido/)
  })
})

describe('errores de la base', () => {
  it('cada código da su respuesta; solo se muestran los mensajes propios', () => {
    const propio = 'Mensaje propio de la base.'
    const casos: [string, string, number, string][] = [
      ['42501', propio, 403, propio],
      ['42501', 'new row violates row-level security policy for table "membresias"', 403, 'No puedes hacer ese cambio en esta cuenta.'],
      ['42501', 'permission denied for table membresias', 403, 'No puedes hacer ese cambio en esta cuenta.'],
      ['MU010', propio, 409, propio],
      ['MU011', propio, 409, propio],
      ['MU012', propio, 422, propio],
      ['22023', propio, 400, propio],
      ['22P02', 'invalid input syntax for type uuid: "x"', 400, 'Hay un rol o un centro que no es válido.'],
      ['23503', 'insert or update on table "membresias" violates foreign key constraint', 400, 'Hay un rol o un centro que no es válido.'],
      ['23514', 'new row for relation "membresias" violates check constraint', 400, 'Hay un rol o un centro que no es válido.'],
      ['PGRST202', 'Could not find the function', 500, 'No se pudo completar. Inténtalo de nuevo.'],
    ]
    for (const [code, message, status, texto] of casos) {
      const e = errorDeBase({ code, message })
      expect(e, `${code} ${message}`).toBeInstanceOf(ErrorSolicitud)
      expect([e.status, e.message], `${code} ${message}`).toEqual([status, texto])
    }
  })
})

describe('lo que se le pide a la base', () => {
  /** Cliente que solo responde a rpc y apunta las llamadas. */
  function clienteRpc(respuesta: { data: unknown; error: { code?: string; message?: string } | null }) {
    const llamadas: [string, Record<string, unknown> | undefined][] = []
    return {
      llamadas,
      rpc: async (funcion: string, args?: Record<string, unknown>) => {
        llamadas.push([funcion, args])
        return respuesta
      },
    }
  }

  const sinRespuesta = { data: null, error: { code: '', message: 'TypeError: fetch failed' } }

  it('solo un «sí» sin error cuenta como permiso', async () => {
    expect(await preguntarALaBase(clienteRpc({ data: true, error: null }), 'es_admin_app')).toBe(true)
    for (const r of [
      { data: false, error: null },
      { data: null, error: null },
      { data: 'true', error: null },
      { data: null, error: { code: '42501', message: 'permission denied for function es_admin_app' } },
    ]) {
      expect(await preguntarALaBase(clienteRpc(r), 'es_admin_app')).toBe(false)
    }
    const cliente = clienteRpc({ data: false, error: null })
    expect((await falla(() => exigirPoderAdministrar(cliente, PERSONA))).status).toBe(403)
    expect(cliente.llamadas).toEqual([['puedo_administrar_cuenta', { persona: PERSONA }]])
  })

  it('no poder preguntar no es un «no»: es un error 500 que guarda la causa', async () => {
    for (const r of [sinRespuesta, { data: true, error: { code: 'PGRST202', message: 'Could not find the function' } }]) {
      const e = await falla(() => preguntarALaBase(clienteRpc(r), 'es_admin_app'))
      expect([e.status, e.message, e.cause]).toEqual([500, 'No se pudo completar. Inténtalo de nuevo.', r.error])
    }
    const cortado = new Error('sin conexión')
    const e = await falla(() => preguntarALaBase({ rpc: async () => Promise.reject(cortado) }, 'es_admin_app'))
    expect([e.status, e.cause]).toEqual([500, cortado])
  })

  it('guardar roles es una sola llamada, con «mostradas» aunque sea nulo', async () => {
    const pedidas = [{ rol: 'mvz' as const, centro_id: null }]
    const cliente = clienteRpc({ data: null, error: null })
    await guardarMembresias(cliente, PERSONA, pedidas, null)
    expect(cliente.llamadas).toEqual([['guardar_membresias', { persona: PERSONA, membresias: pedidas, mostradas: null }]])
    const rechaza = clienteRpc({ data: null, error: { code: 'MU011', message: 'Cambiaron.' } })
    expect((await falla(() => guardarMembresias(rechaza, PERSONA, pedidas, []))).status).toBe(409)
  })

  /** Responde «sí» o «no» según la función que se le pregunte. */
  function clienteQueContesta(si: string[]) {
    const llamadas: string[] = []
    return {
      llamadas,
      rpc: async (funcion: string) => {
        llamadas.push(funcion)
        return { data: si.includes(funcion), error: null }
      },
    }
  }

  it('antes de entregar una contraseña se vuelve a preguntar; con «sí» no se cambia', async () => {
    const anular = vi.fn(async () => {})
    const ordinaria = clienteQueContesta(['puedo_administrar_cuenta'])
    await exigirPoderEntregar(ordinaria, PERSONA, anular)
    await exigirPoderEntregar(ordinaria, PERSONA, anular, [{ rol: 'mvz', centro_id: null }])
    expect(ordinaria.llamadas).toEqual(['puedo_administrar_cuenta', 'puedo_administrar_cuenta'])
    // Alta de un rol reservado: la misma pregunta que la permitió (Dirección de red, con o sin fecha de fin).
    const reservada = clienteQueContesta(['es_admin_app', 'tengo_rol_de_red'])
    await exigirPoderEntregar(reservada, PERSONA, anular, [{ rol: 'direccion', centro_id: null }])
    expect(reservada.llamadas).toEqual(['es_admin_app', 'tengo_rol_de_red'])
    expect(anular).not.toHaveBeenCalled()
  })

  it.each([
    ['una cuenta', ['es_admin_app', 'tengo_rol_de_red'], undefined],
    ['un alta reservada sin Dirección', ['es_admin_app', 'puedo_administrar_cuenta'], [{ rol: 'admin_app' as const, centro_id: null }]],
    ['un alta reservada sin admin_app', ['tengo_rol_de_red', 'puedo_administrar_cuenta'], [{ rol: 'administracion' as const, centro_id: null }]],
  ])('con «no» para %s se cambia la contraseña y responde 403', async (_caso, si, pedidas) => {
    const anular = vi.fn(async () => {})
    const e = await falla(() => exigirPoderEntregar(clienteQueContesta(si), PERSONA, anular, pedidas))
    expect(e.status).toBe(403)
    expect(anular).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['la base no responde', async () => sinRespuesta],
    ['la llamada se corta', async () => Promise.reject(new Error('sin conexión'))],
  ])('si %s, pregunta dos veces, cambia la contraseña y responde 500', async (_caso, contestar) => {
    const anular = vi.fn(async () => {})
    const rpc = vi.fn(contestar)
    const e = await falla(() => exigirPoderEntregar({ rpc }, PERSONA, anular))
    expect(e.status).toBe(500)
    expect(e.message).toBe('La contraseña cambió, pero no se pudo confirmar tu permiso. Vuelve a tocar «Nueva contraseña temporal».')
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(anular).toHaveBeenCalledTimes(1)
  })

  it('si no se puede cambiar, se registra con el id de la cuenta y responde el mismo error', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fallo = new Error('Auth no respondió')
    const e = await falla(() => exigirPoderEntregar(clienteQueContesta([]), PERSONA, async () => Promise.reject(fallo)))
    expect(e.status).toBe(403)
    expect(registro).toHaveBeenCalledWith(expect.stringContaining('admin-usuarios'), PERSONA, fallo)
    registro.mockRestore()
  })

  it('actualizar a una persona sin que cambie ninguna fila es un error', async () => {
    const cliente = (filas: unknown[]) => ({
      from: () => ({
        insert: async () => ({ data: null, error: null }),
        update: () => ({ eq: () => ({ select: async () => ({ data: filas, error: null }) }) }),
      }),
    })
    expect((await falla(() => guardarPersona(cliente([]), { id: PERSONA, activa: false }, false))).status).toBe(403)
    await expect(guardarPersona(cliente([{ id: PERSONA }]), { id: PERSONA, activa: false }, false)).resolves.toBeUndefined()
  })
})
