/**
 * Reglas del correo con el código para entrar. Sin dependencias: lo usan la Edge Function `correos`
 * (Deno) y las pruebas.
 *
 * - Supabase Auth genera el código y pide el envío con un pedido firmado (Standard Webhooks). Aquí
 *   se revisa la firma, se decide qué hacer según el tipo de correo y se escribe el texto.
 * - El único correo que sale es el código para entrar. Va sin enlaces y sin imágenes.
 * - Nada de aquí escribe registros: ni el código ni la dirección deben aparecer en ellos.
 */

/** Las cuentas de este dominio no tienen buzón: nunca reciben correos. Igual que DOMINIO_USUARIOS. */
export const DOMINIO_SIN_CORREO = 'equipo.grupomurlota.com'

/** Dígitos del código. Debe coincidir con el largo configurado en Supabase Auth. */
export const LONGITUD_CODIGO = 8

/** Claves fijas que viajan en la respuesta; el texto para la persona lo pone la app. */
export const ERRORES_CORREO = {
  tope: 'TOPE_DE_CORREOS',
  noEnviado: 'CORREO_NO_ENVIADO',
  noDisponible: 'CORREO_NO_DISPONIBLE',
} as const

export type Decision =
  | { hacer: 'enviar'; para: string; codigo: string }
  /** Se responde que todo salió bien, pero no sale ningún correo. */
  | { hacer: 'descartar' }
  | { hacer: 'rechazar'; error: string }

// ---------------------------------------------------------------------------------------------
// Firma
// ---------------------------------------------------------------------------------------------

const PREFIJO_SECRETO = 'v1,whsec_'
const PREFIJO_FIRMA = 'v1,'
/** Un pedido con la hora más lejos que esto, atrasada o adelantada, no se acepta. */
const TOLERANCIA_SEGUNDOS = 5 * 60

/** Base64 estándar a bytes; nulo si el texto no es base64 o viene vacío. */
function deBase64(texto: string) {
  if (texto === '' || !/^[A-Za-z0-9+/]+={0,2}$/.test(texto)) return null
  try {
    const binario = atob(texto)
    const bytes = new Uint8Array(binario.length)
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
    return bytes.length > 0 ? bytes : null
  } catch {
    return null
  }
}

/**
 * Dice si el pedido lo firmó quien tiene el secreto (Standard Webhooks): HMAC-SHA256 de
 * `webhook-id.webhook-timestamp.cuerpo`, con el cuerpo tal como llegó, sin volver a armarlo.
 *
 * - `secreto` es `v1,whsec_<base64>`; pueden venir varios separados por `|` y basta con uno.
 * - `webhook-signature` puede traer varias firmas `v1,<base64>` separadas por espacio o por coma
 *   y espacio.
 * - Cualquier dato faltante o mal escrito responde `false`; nunca lanza.
 */
export async function verificarFirma(d: { secreto: string; encabezados: Headers; cuerpo: string; ahora: Date }): Promise<boolean> {
  try {
    const id = d.encabezados.get('webhook-id')
    const hora = d.encabezados.get('webhook-timestamp')
    const firmado = d.encabezados.get('webhook-signature')
    if (!id || !hora || !firmado) return false

    if (!/^\d+$/.test(hora)) return false
    const diferencia = Math.abs(Math.floor(d.ahora.getTime() / 1000) - Number(hora))
    if (!Number.isFinite(diferencia) || diferencia > TOLERANCIA_SEGUNDOS) return false

    const firmas = firmado
      .trim()
      .split(/,?\s+/)
      .flatMap((parte) => {
        const bytes = parte.startsWith(PREFIJO_FIRMA) ? deBase64(parte.slice(PREFIJO_FIRMA.length)) : null
        return bytes ? [bytes] : []
      })
    if (firmas.length === 0) return false

    const datos = new TextEncoder().encode(`${id}.${hora}.${d.cuerpo}`)
    for (const uno of d.secreto.split('|')) {
      const texto = uno.trim()
      if (!texto.startsWith(PREFIJO_SECRETO)) continue
      const bytesLlave = deBase64(texto.slice(PREFIJO_SECRETO.length))
      if (!bytesLlave) continue
      const llave = await crypto.subtle.importKey('raw', bytesLlave, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
      for (const firma of firmas) {
        if (await crypto.subtle.verify('HMAC', llave, firma, datos)) return true
      }
    }
    return false
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------------------------
// Qué hacer con cada pedido
// ---------------------------------------------------------------------------------------------

/** El único tipo que manda un correo: el código para entrar. */
const TIPO_CODIGO_PARA_ENTRAR = 'magiclink'

/** Avisos de Auth que no llevan código. Se dan por atendidos sin mandar nada. */
const AVISOS_SIN_CORREO: readonly string[] = [
  'password_changed_notification',
  'email_changed_notification',
  'phone_changed_notification',
  'identity_linked_notification',
  'identity_unlinked_notification',
  'mfa_factor_enrolled_notification',
  'mfa_factor_unenrolled_notification',
]

const FORMA_CODIGO = new RegExp(`^[0-9]{${LONGITUD_CODIGO}}$`)
const FORMA_CORREO = /^[^\s@]+@[^\s@]+$/

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function rechazar(error: string): Decision {
  return { hacer: 'rechazar', error }
}

/**
 * Decide qué hacer con un pedido de Auth (`{ user, email_data }`).
 *
 * - `magiclink`: enviar `email_data.token` a `user.email`. Si la cuenta es del dominio sin correo
 *   o está en pausa (`banned_until` en el futuro), se descarta: Auth recibe un «listo» y no sale
 *   nada.
 * - Los avisos que terminan en `_notification` se descartan.
 * - Los demás tipos (`recovery`, `email_change`, `signup`, `invite`, `reauthentication` y
 *   cualquiera que no se conozca) se rechazan: la app no los usa.
 * - Un pedido incompleto, o un código que no sean exactamente LONGITUD_CODIGO dígitos, se rechaza
 *   antes de mirar a quién va: nunca sale un código de otro largo.
 */
export function decidir(pedido: unknown, ahora: Date): Decision {
  if (!esObjeto(pedido) || !esObjeto(pedido.email_data)) return rechazar(ERRORES_CORREO.noEnviado)
  const tipo = pedido.email_data.email_action_type
  if (typeof tipo !== 'string' || tipo === '') return rechazar(ERRORES_CORREO.noEnviado)

  if (AVISOS_SIN_CORREO.includes(tipo)) return { hacer: 'descartar' }
  if (tipo !== TIPO_CODIGO_PARA_ENTRAR) return rechazar(ERRORES_CORREO.noDisponible)

  if (!esObjeto(pedido.user)) return rechazar(ERRORES_CORREO.noEnviado)
  const para = typeof pedido.user.email === 'string' ? pedido.user.email.trim() : ''
  const codigo = pedido.email_data.token
  if (!FORMA_CORREO.test(para)) return rechazar(ERRORES_CORREO.noEnviado)
  if (typeof codigo !== 'string' || !FORMA_CODIGO.test(codigo)) return rechazar(ERRORES_CORREO.noEnviado)

  const dominio = para.slice(para.lastIndexOf('@') + 1).toLowerCase()
  if (dominio === DOMINIO_SIN_CORREO) return { hacer: 'descartar' }

  const pausa = pedido.user.banned_until
  if (typeof pausa === 'string' && Date.parse(pausa) > ahora.getTime()) return { hacer: 'descartar' }

  return { hacer: 'enviar', para, codigo }
}

// ---------------------------------------------------------------------------------------------
// Texto del correo
// ---------------------------------------------------------------------------------------------

const ASUNTO = 'Tu código para entrar a MurlotApp'

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Escribe el correo del código, en texto y en HTML. Un párrafo por línea, sin enlaces ni imágenes.
 * El asunto no lleva el código: se ve en los avisos del celular aunque esté bloqueado.
 */
export function redactar(codigo: string): { subject: string; text: string; html: string } {
  const antes = 'Tu código para entrar a MurlotApp es:'
  const despues = [
    'Vence en 15 minutos. Si pediste varios, solo sirve el último.',
    'Escríbelo en la app. No se lo des a nadie: en Grupo Murlota nunca te lo vamos a pedir.',
    'Si no lo pediste, no lo compartas. Si te llegan varios, avisa a quien administra la app.',
  ]
  const text = `${[antes, codigo, ...despues].join('\n\n')}\n`
  const html = [
    `<p>${antes}</p>`,
    `<p><strong>${escaparHtml(codigo)}</strong></p>`,
    ...despues.map((parrafo) => `<p>${parrafo}</p>`),
  ].join('\n')
  return { subject: ASUNTO, text, html }
}
