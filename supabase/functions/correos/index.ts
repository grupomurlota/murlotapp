// Edge Function «correos»: manda por correo el código para entrar.
//
// La llama Supabase Auth (Send Email Hook), no la app. No llega con sesión: se despliega sin
// verificación de JWT y cada pedido se acepta solo si trae la firma del secreto del hook.
//
// Corre en Supabase (Deno). Sus secretos viven en el entorno de la función, nunca en el repositorio:
// RESEND_API_KEY, SEND_EMAIL_HOOK_SECRET y CORREO_REMITENTE. La dirección de la base y la llave de
// servicio las pone Supabase (ver _shared/llaves.ts).
//
// Qué contesta:
// - Listo, se haya enviado o no hiciera falta enviar: 200 {}.
// - No se pudo: 200 {"error":{"http_code":n,"message":CLAVE}}. Auth solo lee el error cuando la
//   respuesta es 200; así la clave llega a la app, que pone el texto. Tope del día: 429; lo demás: 400.
// - Pedido sin firma válida: 401. Función sin configurar: 500. Otro método: 405.
// Ninguna respuesta lleva Retry-After: Auth repetiría el pedido.
//
// El registro de una falla lleva el tipo de correo, el identificador del pedido y qué falló. Nunca el
// código, la dirección ni una llave.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { llaveServicio } from '../_shared/llaves.ts'
import { decidir, ERRORES_CORREO, redactar, verificarFirma } from '../_shared/correos.ts'

const URL_RESEND = 'https://api.resend.com/emails'

// Auth espera la respuesta 5 segundos en total, contando el arranque de la función. Si se pasa,
// descarta el código aunque el correo ya haya salido: por eso cada paso tiene su propio límite.
const ESPERA_BASE_MS = 1000
const ESPERA_RESEND_MS = 2500

function responder(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })
}

/** Con `status` 200 (lo normal) la clave llega a la app con el estado `http_code`. */
function responderError(clave: string, http_code: number, status = 200): Response {
  return responder({ error: { http_code, message: clave } }, status)
}

/** Un dato del pedido que puede ir al registro: solo letras, números, guiones y guion bajo. */
function etiqueta(valor: unknown): string | null {
  return typeof valor === 'string' && /^[\w-]{1,64}$/.test(valor) ? valor : null
}

function registrar(tipo: string | null, id: string | null, estado: string): void {
  console.error('correos', tipo, id, estado)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responderError(ERRORES_CORREO.noEnviado, 405, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const servicio = llaveServicio((n) => Deno.env.get(n))
  const llaveResend = Deno.env.get('RESEND_API_KEY')
  const secreto = Deno.env.get('SEND_EMAIL_HOOK_SECRET')
  const remitente = Deno.env.get('CORREO_REMITENTE')
  if (!url || !servicio || !llaveResend || !secreto || !remitente) {
    registrar(null, null, 'sin configurar')
    return responderError(ERRORES_CORREO.noEnviado, 500, 500)
  }

  let tipo: string | null = null
  let id: string | null = null
  try {
    // La firma se revisa sobre el texto tal como llegó, antes de leerlo.
    const cuerpo = await req.text()
    if (!(await verificarFirma({ secreto, encabezados: req.headers, cuerpo, ahora: new Date() }))) {
      registrar(null, null, 'firma')
      return responderError(ERRORES_CORREO.noEnviado, 401, 401)
    }

    let pedido: unknown = null
    try {
      pedido = JSON.parse(cuerpo)
    } catch {
      // Se queda en nulo y `decidir` lo rechaza.
    }
    const datos = pedido as { metadata?: { uuid?: unknown }; email_data?: { email_action_type?: unknown } } | null
    tipo = etiqueta(datos?.email_data?.email_action_type)
    // Auth repite el pedido con el mismo identificador: sirve para no mandar dos veces el mismo correo.
    id = etiqueta(datos?.metadata?.uuid)

    const decision = decidir(pedido, new Date())
    if (decision.hacer === 'descartar') return responder({})
    if (decision.hacer === 'rechazar') {
      registrar(tipo, id, decision.error)
      return responderError(decision.error, 400)
    }

    // 1. Apartar un lugar de los del día para esa dirección. La dirección viaja en el cuerpo.
    let lugar: { data: unknown; error: { code?: unknown } | null }
    try {
      const base = createClient(url, servicio, { auth: { persistSession: false, autoRefreshToken: false } })
      lugar = await base.rpc('apartar_correo', { correo: decision.para }).abortSignal(AbortSignal.timeout(ESPERA_BASE_MS))
    } catch {
      lugar = { data: null, error: {} }
    }
    if (lugar.error || typeof lugar.data !== 'boolean') {
      const codigoDeBase = etiqueta(lugar.error?.code)
      registrar(tipo, id, codigoDeBase ? `base ${codigoDeBase}` : 'base sin respuesta')
      return responderError(ERRORES_CORREO.noEnviado, 400)
    }
    if (!lugar.data) {
      registrar(tipo, id, 'tope')
      return responderError(ERRORES_CORREO.tope, 429)
    }

    // 2. Enviar. De la respuesta de Resend solo se usa el estado: su texto puede repetir la dirección.
    let estado: number | null = null
    try {
      const encabezados: Record<string, string> = { Authorization: `Bearer ${llaveResend}`, 'Content-Type': 'application/json' }
      if (id) encabezados['Idempotency-Key'] = id
      const enviado = await fetch(URL_RESEND, {
        method: 'POST',
        headers: encabezados,
        body: JSON.stringify({ from: remitente, to: [decision.para], ...redactar(decision.codigo) }),
        signal: AbortSignal.timeout(ESPERA_RESEND_MS),
      })
      estado = enviado.status
      void enviado.body?.cancel().catch(() => undefined)
    } catch {
      // Sin respuesta a tiempo: `estado` se queda en nulo.
    }
    if (estado !== null && estado >= 200 && estado < 300) return responder({})

    registrar(tipo, id, estado === null ? 'resend sin respuesta' : `resend ${estado}`)
    return responderError(ERRORES_CORREO.noEnviado, 400)
  } catch {
    // Una respuesta 500 llegaría a la app como falta de señal.
    registrar(tipo, id, 'error')
    return responderError(ERRORES_CORREO.noEnviado, 400)
  }
})
