// @vitest-environment node
/**
 * La Edge Function `correos` tal como está (index.ts), con `Deno`, el cliente de Supabase y la red de
 * mentira: qué pedidos acepta, cuándo aparta un lugar, qué manda a Resend y qué contesta a Auth.
 * Datos inventados.
 */
import { createHmac } from 'node:crypto'
import { vi } from 'vitest'
import { redactar } from '../supabase/functions/_shared/correos'

const UUID = 'b6f2a0de-1c5e-4f0b-9a52-0d7c1c4f9a10'
const CORREO = 'ana@ejemplo.test'
const CODIGO = '12345678'
const URL_RESEND = 'https://api.resend.com/emails'

// Llaves inventadas: se arman aquí, no salen de ningún proyecto.
const LLAVE_HOOK = Buffer.from('llave inventada del hook para las pruebas').toString('base64')
const OTRA_LLAVE = Buffer.from('otra llave inventada para las pruebas').toString('base64')
const ENTORNO: Record<string, string> = {
  SUPABASE_URL: 'http://base.test',
  SUPABASE_SERVICE_ROLE_KEY: 'llave-servicio-inventada',
  RESEND_API_KEY: 'llave-resend-inventada',
  SEND_EMAIL_HOOK_SECRET: `v1,whsec_${LLAVE_HOOK}`,
  CORREO_REMITENTE: 'MurlotApp <acceso@avisos.ejemplo.test>',
}
const SECRETOS = ['RESEND_API_KEY', 'SEND_EMAIL_HOOK_SECRET', 'CORREO_REMITENTE'] as const

type RespuestaBase = { data: unknown; error: { code?: string; message?: string } | null }

const falso = vi.hoisted(() => ({
  /** Con qué dirección y qué llave se creó cada cliente de la base. */
  clientes: [] as string[],
  /** Cada llamada a una función de la base, con sus datos. */
  apartados: [] as { funcion: string; datos: unknown }[],
  /** Qué contesta la base; recibe la señal que le pasaron, si le pasaron alguna. */
  base: (_senal: AbortSignal | undefined): Promise<unknown> => Promise.resolve({ data: true, error: null }),
}))

vi.mock('npm:@supabase/supabase-js@2', () => ({
  createClient: (url: string, llave: string) => {
    falso.clientes.push(`${url} ${llave}`)
    return {
      rpc: (funcion: string, datos: unknown) => {
        falso.apartados.push({ funcion, datos })
        let senal: AbortSignal | undefined
        // Como el pedido de supabase-js: se le puede poner una señal y se espera con `await`.
        const pedido = {
          abortSignal: (s: AbortSignal) => {
            senal = s
            return pedido
          },
          then: (bien: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => falso.base(senal).then(bien, mal),
        }
        return pedido
      },
    }
  },
}))

let atender: (req: Request) => Promise<Response>
let entorno: Record<string, string>
const red = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>()
const registro = vi.fn()

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (n: string) => entorno[n] }, serve: (h: typeof atender) => void (atender = h) })
  vi.stubGlobal('fetch', red)
  // Se carga con glob para que `tsc -b` no revise aquí un archivo de Deno.
  await Object.values(import.meta.glob('../supabase/functions/correos/index.ts'))[0]!()
})

afterAll(() => vi.unstubAllGlobals())

beforeEach(() => {
  entorno = { ...ENTORNO }
  Object.assign(falso, { clientes: [], apartados: [], base: () => Promise.resolve({ data: true, error: null }) })
  red.mockReset()
  red.mockImplementation(async () => resend(200, { id: 'correo-inventado-1' }))
  registro.mockClear()
  for (const salida of ['error', 'warn', 'info', 'log'] as const) vi.spyOn(console, salida).mockImplementation(registro)
})

afterEach(() => vi.restoreAllMocks())

const resend = (status: number, cuerpo: unknown, encabezados: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json', ...encabezados } })

/** Nunca contesta: solo termina cuando quien llama deja de esperar. */
const colgar = (senal: AbortSignal | null | undefined) =>
  new Promise<never>((_, rechazar) => senal?.addEventListener('abort', () => rechazar(senal.reason)))

/** La base, cuando se corta la espera, no lanza: contesta con un error (así lo hace supabase-js). */
const baseColgada = (senal: AbortSignal | undefined): Promise<RespuestaBase> =>
  colgar(senal).catch((e: Error) => ({ data: null, error: { code: '', message: `${e.name}: ${e.message}` } }))

type Cambios = { metadata?: Record<string, unknown>; user?: Record<string, unknown>; email_data?: Record<string, unknown> }

/** El pedido que manda Auth al pedir un código para entrar. */
const pedido = (cambios: Cambios = {}) => ({
  metadata: { uuid: UUID, time: '2026-12-23T18:00:00Z', name: 'send-email', ip_address: '203.0.113.7', ...cambios.metadata },
  user: { id: '00000000-0000-4000-8000-0000000000a1', aud: 'authenticated', role: 'authenticated', email: CORREO, ...cambios.user },
  email_data: {
    token: CODIGO,
    token_hash: 'huella-inventada',
    redirect_to: '',
    email_action_type: 'magiclink',
    site_url: 'http://app.test',
    token_new: '',
    token_hash_new: '',
    ...cambios.email_data,
  },
})

/** La firma se calcula aparte, con node:crypto, como la calcula quien manda el pedido. */
const firmar = (cuerpo: string, id: string, segundos: number, llave = LLAVE_HOOK) =>
  `v1,${createHmac('sha256', Buffer.from(llave, 'base64')).update(`${id}.${segundos}.${cuerpo}`).digest('base64')}`

type Opciones = { id?: string; firma?: (cuerpo: string, id: string, segundos: number) => string | null; metodo?: string }

async function pedir(contenido: unknown = pedido(), o: Opciones = {}) {
  const cuerpo = typeof contenido === 'string' ? contenido : JSON.stringify(contenido)
  const id = o.id ?? 'msg_inventado_1'
  const segundos = Math.floor(Date.now() / 1000)
  const headers = new Headers({ 'Content-Type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(segundos) })
  const firma = (o.firma ?? firmar)(cuerpo, id, segundos)
  if (firma !== null) headers.set('webhook-signature', firma)
  const metodo = o.metodo ?? 'POST'
  const r = await atender(new Request('http://funciones.test/correos', { method: metodo, headers, body: metodo === 'POST' ? cuerpo : undefined }))
  const texto = await r.text()
  return { status: r.status, tipo: r.headers.get('Content-Type'), reintento: r.headers.get('Retry-After'), texto, json: JSON.parse(texto) as unknown }
}

/** Lo que salió hacia Resend. */
const envios = () =>
  red.mock.calls.map(([url, init]) => ({
    url: String(url),
    metodo: init?.method,
    encabezados: new Headers(init?.headers),
    cuerpo: JSON.parse(String(init?.body)) as Record<string, unknown>,
  }))

const conError = (http_code: number, message: string) => ({ error: { http_code, message } })
const NO_ENVIADO = conError(400, 'CORREO_NO_ENVIADO')

/** Ni se preguntó a la base ni salió nada a Resend. */
function sinApartarNiEnviar() {
  expect(falso.apartados).toEqual([])
  expect(red).not.toHaveBeenCalled()
}

it('con la firma correcta manda un solo correo con el código', async () => {
  const r = await pedir()
  expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', {}])

  expect(falso.clientes).toEqual(['http://base.test llave-servicio-inventada'])
  expect(falso.apartados).toEqual([{ funcion: 'apartar_correo', datos: { correo: CORREO } }])

  const [correo, ...otros] = envios()
  expect(otros).toEqual([])
  expect([correo!.url, correo!.metodo]).toEqual([URL_RESEND, 'POST'])
  expect(correo!.encabezados.get('Authorization')).toBe('Bearer llave-resend-inventada')
  expect(correo!.encabezados.get('Content-Type')).toBe('application/json')
  expect(correo!.encabezados.get('Idempotency-Key')).toBe(UUID)
  expect(correo!.cuerpo).toEqual({ from: ENTORNO.CORREO_REMITENTE, to: [CORREO], ...redactar(CODIGO) })
  expect(String(correo!.cuerpo.text)).toContain(CODIGO)
})

it('solo recibe pedidos POST', async () => {
  const r = await pedir(pedido(), { metodo: 'GET' })
  expect([r.status, r.tipo]).toEqual([405, 'application/json'])
  sinApartarNiEnviar()
})

it('sin firma o con otra responde 401 y no aparta ni envía', async () => {
  const firmas: Opciones['firma'][] = [
    () => null,
    () => '',
    (cuerpo, id, segundos) => firmar(cuerpo, id, segundos, OTRA_LLAVE),
    (cuerpo, id, segundos) => firmar(`${cuerpo} `, id, segundos),
    (cuerpo, id, segundos) => firmar(cuerpo, id, segundos - 600),
  ]
  for (const firma of firmas) {
    const r = await pedir(pedido(), { firma })
    expect([r.status, r.tipo]).toEqual([401, 'application/json'])
  }
  sinApartarNiEnviar()
})

it('sin configuración responde 500 y no envía', async () => {
  for (const falta of [...SECRETOS, 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
    entorno = { ...ENTORNO }
    delete entorno[falta]
    const r = await pedir()
    expect([falta, r.status, r.tipo]).toEqual([falta, 500, 'application/json'])
  }
  for (const vacio of SECRETOS) {
    entorno = { ...ENTORNO, [vacio]: '' }
    expect([vacio, (await pedir()).status]).toEqual([vacio, 500])
  }
  sinApartarNiEnviar()
})

it('una dirección interna o una cuenta bloqueada responde 200 {} sin apartar ni enviar', async () => {
  const casos = [
    pedido({ user: { email: 'ana@equipo.grupomurlota.com' } }),
    pedido({ user: { email: 'Ana@EQUIPO.grupomurlota.com' } }),
    pedido({ user: { banned_until: new Date(Date.now() + 86_400_000).toISOString() } }),
    pedido({ email_data: { email_action_type: 'password_changed_notification', token: '' } }),
  ]
  for (const caso of casos) {
    const r = await pedir(caso)
    expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', {}])
  }
  sinApartarNiEnviar()
})

it('un pedido `recovery` responde con el error adentro, sin apartar ni enviar', async () => {
  for (const tipo of ['recovery', 'email_change', 'signup', 'invite', 'reauthentication', 'tipo_inventado']) {
    const r = await pedir(pedido({ email_data: { email_action_type: tipo } }))
    expect([tipo, r.status, r.tipo, r.json]).toEqual([tipo, 200, 'application/json', conError(400, 'CORREO_NO_DISPONIBLE')])
  }
  sinApartarNiEnviar()
})

it('un código de otro largo, o un pedido que no se entiende, no aparta ni envía', async () => {
  const casos = [pedido({ email_data: { token: '123456' } }), pedido({ email_data: { token: '123456789' } }), pedido({ user: { email: '' } }), 'esto no es JSON', 'null', '{}']
  for (const caso of casos) {
    const r = await pedir(caso)
    expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', NO_ENVIADO])
  }
  sinApartarNiEnviar()
})

it('al llegar al tope responde 200 con el error adentro y no envía', async () => {
  falso.base = async () => ({ data: false, error: null })
  const r = await pedir()
  expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', conError(429, 'TOPE_DE_CORREOS')])
  expect(falso.apartados).toHaveLength(1)
  expect(red).not.toHaveBeenCalled()
})

it('si la base no contesta no envía', async () => {
  const respuestas: (typeof falso.base)[] = [
    baseColgada,
    async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }),
    async () => ({ data: null, error: null }),
    async () => {
      throw new TypeError('fetch failed')
    },
  ]
  for (const base of respuestas) {
    falso.base = base
    const inicio = performance.now()
    const r = await pedir()
    expect(performance.now() - inicio).toBeLessThan(2000)
    expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', NO_ENVIADO])
  }
  expect(falso.apartados).toHaveLength(respuestas.length)
  expect(red).not.toHaveBeenCalled()
})

it.each([401, 422, 429, 500])('si Resend responde %s, el error es CORREO_NO_ENVIADO', async (status) => {
  red.mockImplementation(async () => resend(status, { name: 'error_inventado', message: 'No se pudo' }))
  const r = await pedir()
  expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', NO_ENVIADO])
  expect(red).toHaveBeenCalledTimes(1)
})

it('si Resend no contesta, responde antes de 4 segundos', async () => {
  red.mockImplementation((_url, init) => colgar(init?.signal))
  const inicio = performance.now()
  const r = await pedir()
  expect(performance.now() - inicio).toBeLessThan(4000)
  expect([r.status, r.tipo, r.json]).toEqual([200, 'application/json', NO_ENVIADO])
  expect(red).toHaveBeenCalledTimes(1)

  red.mockImplementation(async () => {
    throw new TypeError('fetch failed')
  })
  expect((await pedir()).json).toEqual(NO_ENVIADO)
}, 8000)

it('el mismo pedido repetido usa la misma llave de idempotencia', async () => {
  await pedir(pedido(), { id: 'msg_inventado_1' })
  await pedir(pedido(), { id: 'msg_inventado_2' })
  expect(envios().map((e) => e.encabezados.get('Idempotency-Key'))).toEqual([UUID, UUID])

  await pedir(pedido({ metadata: { uuid: 'c1d2e3f4-0000-4000-8000-00000000000b' } }), { id: 'msg_inventado_3' })
  expect(envios()[2]!.encabezados.get('Idempotency-Key')).toBe('c1d2e3f4-0000-4000-8000-00000000000b')
})

it('ninguna respuesta lleva Retry-After', async () => {
  const respuestas = [await pedir()]
  for (const status of [429, 503]) {
    red.mockImplementation(async () => resend(status, { message: 'Espera' }, { 'Retry-After': '1' }))
    respuestas.push(await pedir())
  }
  falso.base = async () => ({ data: false, error: null })
  respuestas.push(await pedir())
  falso.base = async () => ({ data: null, error: { code: '57014', message: 'canceling statement' } })
  respuestas.push(await pedir())
  respuestas.push(await pedir(pedido({ email_data: { email_action_type: 'recovery' } })))
  respuestas.push(await pedir(pedido(), { firma: () => null }))
  respuestas.push(await pedir(pedido(), { metodo: 'GET' }))
  entorno = { ...ENTORNO, RESEND_API_KEY: '' }
  respuestas.push(await pedir())

  expect(respuestas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200, 401, 405, 500])
  expect(respuestas.map((r) => r.reintento)).toEqual(respuestas.map(() => null))
})

it('ni el registro ni la respuesta llevan el código, la dirección o una llave', async () => {
  const textos = [(await pedir()).texto]

  // Resend repite en su respuesta lo que recibió.
  red.mockImplementation(async () => resend(422, { name: 'validation_error', message: `No se pudo enviar ${CODIGO} a ${CORREO}` }))
  textos.push((await pedir()).texto)
  expect(registro).toHaveBeenCalledWith('correos', 'magiclink', UUID, 'resend 422')

  red.mockImplementation(async () => {
    throw new TypeError(`fetch failed: ${CORREO} ${ENTORNO.RESEND_API_KEY}`)
  })
  textos.push((await pedir()).texto)
  expect(registro).toHaveBeenCalledWith('correos', 'magiclink', UUID, 'resend sin respuesta')

  falso.base = async () => ({ data: null, error: { code: '22023', message: `No se pudo apartar para ${CORREO}` } })
  textos.push((await pedir()).texto)
  expect(registro).toHaveBeenCalledWith('correos', 'magiclink', UUID, 'base 22023')

  falso.base = async () => {
    throw new Error(`${CORREO} ${ENTORNO.SUPABASE_SERVICE_ROLE_KEY}`)
  }
  textos.push((await pedir()).texto)
  expect(registro).toHaveBeenCalledWith('correos', 'magiclink', UUID, 'base sin respuesta')

  falso.base = async () => ({ data: false, error: null })
  textos.push((await pedir()).texto)
  expect(registro).toHaveBeenCalledWith('correos', 'magiclink', UUID, 'tope')

  textos.push((await pedir(pedido({ email_data: { email_action_type: 'recovery' } }))).texto)
  expect(registro).toHaveBeenCalledWith('correos', 'recovery', UUID, 'CORREO_NO_DISPONIBLE')

  // Un tipo o un identificador que traigan otra cosa no se copian al registro.
  textos.push((await pedir(pedido({ metadata: { uuid: CORREO }, email_data: { email_action_type: `${CORREO} ${CODIGO}` } }))).texto)
  expect(registro).toHaveBeenCalledWith('correos', null, null, 'CORREO_NO_DISPONIBLE')

  textos.push((await pedir(pedido(), { firma: () => null })).texto)
  entorno = { ...ENTORNO, CORREO_REMITENTE: '' }
  textos.push((await pedir()).texto)

  const registrado = registro.mock.calls.flat().map((v) => (v instanceof Error ? `${v.message} ${v.stack}` : JSON.stringify(v)))
  const todo = [...textos, ...registrado].join(' ')
  for (const reservado of [CODIGO, CORREO, 'ejemplo.test', LLAVE_HOOK, ENTORNO.RESEND_API_KEY, ENTORNO.SUPABASE_SERVICE_ROLE_KEY]) {
    expect(todo).not.toContain(reservado)
  }
})
