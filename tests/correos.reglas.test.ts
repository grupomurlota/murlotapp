// @vitest-environment node
/** Reglas del correo con el código para entrar: firma del pedido, qué se manda según el tipo y el texto del código. */
import { createHmac } from 'node:crypto'
import {
  DOMINIO_SIN_CORREO,
  ERRORES_CORREO,
  LONGITUD_CODIGO,
  decidir,
  redactar,
  verificarFirma,
} from '../supabase/functions/_shared/correos'
import { DOMINIO_USUARIOS as DOMINIO_DE_LA_FUNCION } from '../supabase/functions/_shared/usuarios'
import { DOMINIO_USUARIOS as DOMINIO_DE_LA_APP } from '../src/features/acceso/normalizarUsuario'

const AHORA = new Date('2026-12-23T18:00:00Z')
const SEGUNDOS = Math.floor(AHORA.getTime() / 1000)
const ID = 'b6f2a0de-1c5e-4f0b-9a52-0d7c1c4f9a10'
const CUERPO = JSON.stringify({ user: { email: 'ana@ejemplo.test' }, email_data: { token: '12345678', email_action_type: 'magiclink' } })

// Llaves inventadas: se arman aquí a partir de una frase, no salen de ningún proyecto.
const llave = (frase: string) => Buffer.from(frase).toString('base64')
const LLAVE_A = llave('llave inventada A para las pruebas')
const LLAVE_B = llave('llave inventada B para las pruebas')
const secreto = (base64: string) => `v1,whsec_${base64}`

/** La firma se calcula aparte, con node:crypto, como la calcula quien manda el pedido. */
function firmar(base64: string, cuerpo = CUERPO, segundos: number | string = SEGUNDOS, id = ID): string {
  return `v1,${createHmac('sha256', Buffer.from(base64, 'base64')).update(`${id}.${segundos}.${cuerpo}`).digest('base64')}`
}

function encabezados(firma: string | null, segundos: number | string | null = SEGUNDOS, id: string | null = ID): Headers {
  const h = new Headers({ 'content-type': 'application/json' })
  if (id !== null) h.set('webhook-id', id)
  if (segundos !== null) h.set('webhook-timestamp', String(segundos))
  if (firma !== null) h.set('webhook-signature', firma)
  return h
}

const revisar = (cambios: Partial<{ secreto: string; encabezados: Headers; cuerpo: string; ahora: Date }> = {}) =>
  verificarFirma({ secreto: secreto(LLAVE_A), encabezados: encabezados(firmar(LLAVE_A)), cuerpo: CUERPO, ahora: AHORA, ...cambios })

describe('verificarFirma', () => {
  it('acepta la firma correcta', async () => {
    expect(await revisar()).toBe(true)
  })

  it('rechaza un byte cambiado en el cuerpo', async () => {
    expect(await revisar({ cuerpo: CUERPO.replace('12345678', '12345679') })).toBe(false)
    expect(await revisar({ cuerpo: `${CUERPO} ` })).toBe(false)
  })

  it('rechaza la firma hecha con otro secreto', async () => {
    expect(await revisar({ encabezados: encabezados(firmar(LLAVE_B)) })).toBe(false)
    expect(await revisar({ secreto: secreto(LLAVE_B) })).toBe(false)
  })

  it('rechaza la firma de otro identificador o de otra hora', async () => {
    expect(await revisar({ encabezados: encabezados(firmar(LLAVE_A), SEGUNDOS, 'otro-identificador') })).toBe(false)
    expect(await revisar({ encabezados: encabezados(firmar(LLAVE_A), SEGUNDOS + 1) })).toBe(false)
  })

  it.each([
    ['webhook-id', encabezados(firmar(LLAVE_A), SEGUNDOS, null)],
    ['webhook-timestamp', encabezados(firmar(LLAVE_A), null)],
    ['webhook-signature', encabezados(null)],
  ])('rechaza el pedido sin el encabezado %s', async (_nombre, incompletos) => {
    expect(await revisar({ encabezados: incompletos })).toBe(false)
  })

  it.each([
    ['atrasada', -301],
    ['adelantada', 301],
  ])('rechaza una hora %s más de 5 minutos', async (_nombre, diferencia) => {
    const segundos = SEGUNDOS + diferencia
    expect(await revisar({ encabezados: encabezados(firmar(LLAVE_A, CUERPO, segundos), segundos) })).toBe(false)
  })

  it.each([-300, -299, 0, 299, 300])('acepta una hora con %i segundos de diferencia', async (diferencia) => {
    const segundos = SEGUNDOS + diferencia
    expect(await revisar({ encabezados: encabezados(firmar(LLAVE_A, CUERPO, segundos), segundos) })).toBe(true)
  })

  it('con dos secretos acepta la firma de cualquiera', async () => {
    const dos = `${secreto(LLAVE_A)}|${secreto(LLAVE_B)}`
    expect(await revisar({ secreto: dos, encabezados: encabezados(firmar(LLAVE_A)) })).toBe(true)
    expect(await revisar({ secreto: dos, encabezados: encabezados(firmar(LLAVE_B)) })).toBe(true)
    expect(await revisar({ secreto: dos, encabezados: encabezados(firmar(llave('una tercera llave inventada'))) })).toBe(false)
  })

  it('acepta varias firmas separadas por coma y espacio, o solo por espacio', async () => {
    const buena = firmar(LLAVE_A)
    const otra = firmar(LLAVE_B)
    expect(await revisar({ encabezados: encabezados(`${otra}, ${buena}`) })).toBe(true)
    expect(await revisar({ encabezados: encabezados(`${buena}, ${otra}`) })).toBe(true)
    expect(await revisar({ encabezados: encabezados(`${otra} ${buena}`) })).toBe(true)
    expect(await revisar({ encabezados: encabezados(`${buena} ${otra}`) })).toBe(true)
    expect(await revisar({ encabezados: encabezados(`${otra}, ${otra}`) })).toBe(false)
  })

  it.each([
    ['vacío', ''],
    ['sin el prefijo', LLAVE_A],
    ['con otro prefijo', `v2,whsec_${LLAVE_A}`],
    ['sin llave', 'v1,whsec_'],
    ['con una llave que no es base64', 'v1,whsec_%%%no-es-base64%%%'],
    ['solo separadores', '|'],
  ])('un secreto mal escrito (%s) responde false, sin lanzar', async (_nombre, malo) => {
    await expect(revisar({ secreto: malo })).resolves.toBe(false)
  })

  it('un secreto mal escrito junto a uno bueno no estorba', async () => {
    expect(await revisar({ secreto: `v1,whsec_%%%|${secreto(LLAVE_A)}` })).toBe(true)
  })

  it.each([
    ['vacía', ''],
    ['sin versión', firmar(LLAVE_A).slice(3)],
    ['de otra versión', firmar(LLAVE_A).replace('v1,', 'v2,')],
    ['que no es base64', 'v1,%%%no-es-base64%%%'],
    ['recortada', firmar(LLAVE_A).slice(0, 20)],
    ['solo la versión', 'v1,'],
  ])('una firma mal escrita (%s) responde false, sin lanzar', async (_nombre, mala) => {
    await expect(revisar({ encabezados: encabezados(mala) })).resolves.toBe(false)
  })

  it.each(['', 'ayer', '1.5', '-1', '1e9', ' '])('una hora mal escrita («%s») responde false, sin lanzar', async (hora) => {
    await expect(revisar({ encabezados: encabezados(firmar(LLAVE_A, CUERPO, hora), hora) })).resolves.toBe(false)
  })
})

const CODIGO = '12345678'

function pedido(tipo: string, usuario: Record<string, unknown> = {}, datos: Record<string, unknown> = {}): unknown {
  return {
    metadata: { uuid: '0b0f3c57-6c58-4a51-8f0f-1f1d2f6f4c11', time: '2026-12-23T18:00:00Z', name: 'send-email', ip_address: '203.0.113.7' },
    user: { id: '7d3f0a8e-2b3c-4a55-9b0e-5a1b2c3d4e5f', aud: 'authenticated', role: 'authenticated', email: 'ana@ejemplo.test', ...usuario },
    email_data: {
      token: tipo.endsWith('_notification') ? '' : CODIGO,
      token_hash: 'huella-inventada',
      redirect_to: '',
      email_action_type: tipo,
      site_url: '',
      token_new: '',
      token_hash_new: '',
      old_email: '',
      ...datos,
    },
  }
}

const ENVIAR = { hacer: 'enviar', para: 'ana@ejemplo.test', codigo: CODIGO }
const DESCARTAR = { hacer: 'descartar' }
const NO_DISPONIBLE = { hacer: 'rechazar', error: ERRORES_CORREO.noDisponible }
const NO_ENVIADO = { hacer: 'rechazar', error: ERRORES_CORREO.noEnviado }

describe('decidir', () => {
  it.each([
    ['magiclink', ENVIAR],
    ['recovery', NO_DISPONIBLE],
    ['email_change', NO_DISPONIBLE],
    ['signup', NO_DISPONIBLE],
    ['invite', NO_DISPONIBLE],
    ['reauthentication', NO_DISPONIBLE],
    ['password_changed_notification', DESCARTAR],
    ['email_changed_notification', DESCARTAR],
    ['phone_changed_notification', DESCARTAR],
    ['identity_linked_notification', DESCARTAR],
    ['identity_unlinked_notification', DESCARTAR],
    ['mfa_factor_enrolled_notification', DESCARTAR],
    ['mfa_factor_unenrolled_notification', DESCARTAR],
    ['tipo_inventado', NO_DISPONIBLE],
  ])('con el tipo %s', (tipo, esperado) => {
    expect(decidir(pedido(tipo), AHORA)).toEqual(esperado)
  })

  it('un aviso inventado no pasa por parecerse a los conocidos', () => {
    expect(decidir(pedido('algo_inventado_notification'), AHORA)).toEqual(NO_DISPONIBLE)
  })

  it('el código para entrar va al correo de la cuenta', () => {
    expect(decidir(pedido('magiclink', { email: 'beto@ejemplo.test' }, { token: '00012345' }), AHORA)).toEqual({
      hacer: 'enviar',
      para: 'beto@ejemplo.test',
      codigo: '00012345',
    })
  })

  it.each(['ana@equipo.grupomurlota.com', 'Ana@EQUIPO.grupomurlota.com', ` ana@${DOMINIO_SIN_CORREO} `])(
    'el dominio sin correo se descarta: «%s»',
    (email) => {
      expect(decidir(pedido('magiclink', { email }), AHORA)).toEqual(DESCARTAR)
    },
  )

  it.each(['x@otroequipo.grupomurlota.com', 'x@equipo.grupomurlota.com.ejemplo.test', 'equipo.grupomurlota.com@ejemplo.test'])(
    'un dominio parecido sí recibe su código: «%s»',
    (email) => {
      expect(decidir(pedido('magiclink', { email }), AHORA)).toEqual({ ...ENVIAR, para: email })
    },
  )

  it.each(['2026-12-23T18:00:01Z', '2126-11-29T18:00:00.123456789Z', '2027-01-01T00:00:00-06:00'])(
    'una cuenta en pausa hasta %s se descarta',
    (banned_until) => {
      expect(decidir(pedido('magiclink', { banned_until }), AHORA)).toEqual(DESCARTAR)
    },
  )

  it.each(['2026-12-23T17:59:59Z', '2020-01-01T00:00:00Z', '', null])('una pausa que ya pasó (%s) no detiene el código', (banned_until) => {
    expect(decidir(pedido('magiclink', { banned_until }), AHORA)).toEqual(ENVIAR)
  })

  it.each([
    ['null', null],
    ['un objeto vacío', {}],
    ['un texto', 'magiclink'],
    ['una lista', []],
    ['sin user', { email_data: { token: CODIGO, email_action_type: 'magiclink' } }],
    ['sin email_data', { user: { email: 'ana@ejemplo.test' } }],
    ['sin tipo', { user: { email: 'ana@ejemplo.test' }, email_data: { token: CODIGO } }],
    ['con un tipo que no es texto', pedido('magiclink', {}, { email_action_type: 7 })],
    ['sin correo', pedido('magiclink', { email: undefined })],
    ['con un correo vacío', pedido('magiclink', { email: '' })],
    ['con un correo sin arroba', pedido('magiclink', { email: 'ana.ejemplo.test' })],
    ['con un correo que no es texto', pedido('magiclink', { email: 42 })],
    ['sin código', pedido('magiclink', {}, { token: undefined })],
    ['con un código que no es texto', pedido('magiclink', {}, { token: 12345678 })],
  ])('un pedido incompleto se rechaza: %s', (_nombre, incompleto) => {
    expect(decidir(incompleto, AHORA)).toEqual(NO_ENVIADO)
  })

  it('un código de 6 dígitos se rechaza', () => {
    expect(decidir(pedido('magiclink', {}, { token: '123456' }), AHORA)).toEqual(NO_ENVIADO)
  })

  it.each([
    ['de 7 dígitos', '1234567'],
    ['de 9 dígitos', '123456789'],
    ['de 8 caracteres con una letra', '1234567a'],
    ['vacío', ''],
    ['con espacios', '1234 5678'],
    ['con un espacio al final', '12345678 '],
    ['con un salto de línea', '12345678\n'],
    ['con dígitos de otro alfabeto', '١٢٣٤٥٦٧٨'],
  ])('un código %s se rechaza', (_nombre, token) => {
    expect(decidir(pedido('magiclink', {}, { token }), AHORA)).toEqual(NO_ENVIADO)
  })

  it('un código de otro largo se rechaza también para quien no recibe correos', () => {
    expect(decidir(pedido('magiclink', { email: `ana@${DOMINIO_SIN_CORREO}` }, { token: '123456' }), AHORA)).toEqual(NO_ENVIADO)
    expect(decidir(pedido('magiclink', { banned_until: '2126-01-01T00:00:00Z' }, { token: '123456' }), AHORA)).toEqual(NO_ENVIADO)
  })

  it('el código lleva 8 dígitos', () => {
    expect(LONGITUD_CODIGO).toBe(8)
    expect(decidir(pedido('magiclink', {}, { token: '9'.repeat(LONGITUD_CODIGO) }), AHORA)).toEqual({ ...ENVIAR, codigo: '99999999' })
  })
})

describe('redactar', () => {
  const correo = redactar('12345678')

  it('el texto y el HTML traen el código seguido y cuánto dura', () => {
    for (const cuerpo of [correo.text, correo.html]) {
      expect(cuerpo).toContain('12345678')
      expect(cuerpo).toContain('15 minutos')
      expect(cuerpo).toContain('solo sirve el último')
      expect(cuerpo).toContain('No se lo des a nadie')
    }
  })

  it('no lleva enlaces ni imágenes', () => {
    for (const cuerpo of [correo.text, correo.html, correo.subject]) {
      for (const prohibido of ['http', 'www', 'href', '<img']) expect(cuerpo.toLowerCase()).not.toContain(prohibido)
    }
  })

  it('el asunto no trae el código', () => {
    expect(correo.subject).toBe('Tu código para entrar a MurlotApp')
    expect(correo.subject).not.toContain('12345678')
    expect(correo.subject).not.toMatch(/\d/)
  })

  it('el texto va con un párrafo por línea y el código solo en la suya', () => {
    const lineas = correo.text.split('\n').filter((linea) => linea !== '')
    expect(lineas).toEqual([
      'Tu código para entrar a MurlotApp es:',
      '12345678',
      'Vence en 15 minutos. Si pediste varios, solo sirve el último.',
      'Escríbelo en la app. No se lo des a nadie: en Grupo Murlota nunca te lo vamos a pedir.',
      'Si no lo pediste, no lo compartas. Si te llegan varios, avisa a quien administra la app.',
    ])
  })

  it('el HTML dice lo mismo que el texto', () => {
    const sinEtiquetas = correo.html
      .replace(/<\/p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .split('\n')
      .map((linea) => linea.trim())
      .filter((linea) => linea !== '')
    expect(sinEtiquetas).toEqual(correo.text.split('\n').filter((linea) => linea !== ''))
  })

  it('lo que recibe nunca se vuelve etiqueta en el HTML', () => {
    const raro = redactar('<b>1&2</b>')
    expect(raro.html).not.toContain('<b>1&2</b>')
    expect(raro.html).toContain('&lt;b&gt;1&amp;2&lt;/b&gt;')
  })
})

describe('el dominio sin correo', () => {
  it('es el mismo que usan la administración de cuentas y la pantalla Entrar', () => {
    expect(DOMINIO_SIN_CORREO).toBe(DOMINIO_DE_LA_FUNCION)
    expect(DOMINIO_SIN_CORREO).toBe(DOMINIO_DE_LA_APP)
  })
})
