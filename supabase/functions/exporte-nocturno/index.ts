// Edge Function «exporte-nocturno» (docs/07: exporte al Brain, bloque 4). PREPARADA, NO ACTIVA.
//
// Copia las vistas operativas (nunca finanzas) a una hoja de cálculo de Google en el Brain, una
// pestaña por vista. Sirve también de respaldo, porque el plan gratuito no tiene copias diarias.
//
// Variables de entorno (en Supabase → Edge Functions → Secrets; nunca en el repositorio):
//   EXPORTE_ACTIVO              "true" para que haga algo; cualquier otro valor = apagado
//   EXPORTE_SECRETO             texto largo al azar; el cron lo manda en el encabezado x-exporte-secreto
//   EXPORTE_HOJA_ID             id de la hoja de cálculo del Brain (compartida con la cuenta de servicio)
//   GOOGLE_CUENTA_SERVICIO      JSON de la llave de la cuenta de servicio de Google
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  los pone Supabase
// Activación paso a paso: supabase/APLICAR.md («Exporte nocturno»).
import { llaveServicio } from '../_shared/llaves.ts'
import { leerTodo } from '../_shared/paginas.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { VISTAS_EXPORTE, aTabla, desdeExporte, exporteActivo, revisarVistas } from '../_shared/exporte.ts'

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })

function hoyMx(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
}

const b64url = (datos: ArrayBuffer | string) => {
  const bytes = typeof datos === 'string' ? new TextEncoder().encode(datos) : new Uint8Array(datos)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Token de Google con la cuenta de servicio (JWT RS256 firmado con WebCrypto). */
async function tokenGoogle(cuenta: { client_email: string; private_key: string }): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000)
  const encabezado = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const reclamo = b64url(
    JSON.stringify({
      iss: cuenta.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: ahora,
      exp: ahora + 3600,
    }),
  )
  const pem = cuenta.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const llave = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const firma = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', llave, new TextEncoder().encode(`${encabezado}.${reclamo}`))
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${encabezado}.${reclamo}.${b64url(firma)}` }),
  })
  if (!r.ok) throw new Error(`Google respondió ${r.status} al pedir el token.`)
  return (await r.json()).access_token as string
}

async function sheets(token: string, hoja: string, ruta: string, metodo: string, cuerpo?: unknown) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${hoja}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  if (!r.ok) throw new Error(`Sheets respondió ${r.status} en ${ruta}.`)
  return r.json()
}

Deno.serve(async (req) => {
  if (!exporteActivo(Deno.env.get('EXPORTE_ACTIVO'))) {
    return json({ activo: false, mensaje: 'El exporte nocturno está preparado pero apagado (EXPORTE_ACTIVO no es "true").' })
  }
  const secreto = Deno.env.get('EXPORTE_SECRETO')
  if (!secreto || req.headers.get('x-exporte-secreto') !== secreto) return json({ error: 'No autorizado.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const llave = llaveServicio((n) => Deno.env.get(n))
  const hoja = Deno.env.get('EXPORTE_HOJA_ID')
  const cuentaTexto = Deno.env.get('GOOGLE_CUENTA_SERVICIO')
  if (!url || !llave || !hoja || !cuentaTexto) return json({ error: 'Faltan variables de entorno del exporte.' }, 500)

  try {
    revisarVistas()
    const db = createClient(url, llave, { auth: { persistSession: false } })
    const token = await tokenGoogle(JSON.parse(cuentaTexto))
    const desde = desdeExporte(hoyMx())

    // Crea las pestañas que falten.
    const info = await sheets(token, hoja, '?fields=sheets.properties.title', 'GET')
    const existentes = new Set<string>((info.sheets ?? []).map((s: { properties: { title: string } }) => s.properties.title))
    const nuevas = VISTAS_EXPORTE.filter((v) => !existentes.has(v.pestana))
    if (nuevas.length) {
      await sheets(token, hoja, ':batchUpdate', 'POST', { requests: nuevas.map((v) => ({ addSheet: { properties: { title: v.pestana } } })) })
    }

    const resumen: Record<string, number> = {}
    for (const v of VISTAS_EXPORTE) {
      const filas = await leerTodo<Record<string, unknown>>((de, a) => {
        let consulta = db.from(v.vista).select('*')
        if (v.columnaFecha) consulta = consulta.gte(v.columnaFecha, desde)
        for (const columna of v.orden) consulta = consulta.order(columna)
        return consulta.range(de, a)
      }).catch((e: { message?: string }) => {
        throw new Error(`No se pudo leer ${v.vista}: ${e?.message ?? 'error'}`)
      })
      const tabla = aTabla(filas)
      const rango = encodeURIComponent(`'${v.pestana}'`)
      await sheets(token, hoja, `/values/${rango}:clear`, 'POST', {})
      await sheets(token, hoja, `/values/${rango}!A1?valueInputOption=RAW`, 'PUT', { values: tabla })
      resumen[v.pestana] = Math.max(0, tabla.length - 1)
    }
    return json({ activo: true, desde, resumen })
  } catch (e) {
    console.error('exporte-nocturno', e)
    return json({ error: e instanceof Error ? e.message : 'Falló el exporte.' }, 500)
  }
})
