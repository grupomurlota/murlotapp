// Edge Function «admin-usuarios» (RF-ACC-05, docs/07 §4): alta de cuentas, roles, baja y
// contraseña temporal. SOLO la puede usar quien tiene el rol admin_app.
//
// Corre en Supabase (Deno). La llave secreta la pone Supabase en el entorno de la función
// (SUPABASE_SERVICE_ROLE_KEY); nunca está en el repositorio ni en la app.
// Despliegue: `supabase functions deploy admin-usuarios` (ver supabase/APLICAR.md).
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  ErrorSolicitud,
  aplicarMembresias,
  esAdminApp,
  generarContrasenaTemporal,
  guardarPersona,
  validarSolicitud,
} from '../_shared/usuarios.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-dispositivo',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function respuesta(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

function hoyMx(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
}

const contrasena = () => generarContrasenaTemporal((b) => crypto.getRandomValues(b))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return respuesta({ error: 'Método no permitido.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const llavePublica = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  const llaveServicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !llavePublica || !llaveServicio) return respuesta({ error: 'La función no está configurada.' }, 500)

  // 1. ¿Quién llama? (con su propio token)
  const autorizacion = req.headers.get('Authorization') ?? ''
  const comoPersona = createClient(url, llavePublica, { global: { headers: { Authorization: autorizacion } }, auth: { persistSession: false } })
  const { data: quien } = await comoPersona.auth.getUser()
  if (!quien?.user) return respuesta({ error: 'Necesitas entrar a la app.' }, 401)

  const admin = createClient(url, llaveServicio, { auth: { persistSession: false } })
  const hoy = hoyMx()

  // 2. Solo admin_app (con su persona activa).
  const [{ data: persona }, { data: membresias }] = await Promise.all([
    admin.from('personas').select('activa').eq('id', quien.user.id).maybeSingle(),
    admin.from('membresias').select('rol, desde, hasta').eq('persona_id', quien.user.id),
  ])
  if (!persona?.activa || !esAdminApp(membresias ?? [], hoy)) {
    return respuesta({ error: 'Solo quien administra la app puede dar de alta o cambiar cuentas.' }, 403)
  }

  try {
    const s = validarSolicitud(await req.json().catch(() => null))
    switch (s.accion) {
      case 'crear': {
        const temporal = contrasena()
        const { data: creado, error } = await admin.auth.admin.createUser({
          email: s.usuario,
          password: temporal,
          email_confirm: true,
          user_metadata: { nombre: s.nombre },
          app_metadata: { must_change_password: true },
        })
        if (error || !creado.user) {
          const ya = /already|registered|exists/i.test(error?.message ?? '')
          throw new ErrorSolicitud(ya ? 'Ya existe una cuenta con ese correo o usuario.' : 'No se pudo crear la cuenta.', ya ? 409 : 400)
        }
        const id = creado.user.id
        try {
          // Persona y roles con el cliente de quien administra: aplican RLS y auditoría.
          await guardarPersona(comoPersona, { id, nombre: s.nombre, correo: s.usuario, activa: true }, true)
          await aplicarMembresias(comoPersona, id, s.membresias, hoy)
        } catch (e) {
          // Sin persona la cuenta no sirve: se quita para poder repetir el alta.
          await admin.auth.admin.deleteUser(id)
          throw e
        }
        const marca = await admin.rpc('exigir_cambio_de_contrasena', { usuario: id })
        if (marca.error) throw marca.error
        return respuesta({ persona_id: id, usuario: s.usuario, contrasena_temporal: temporal })
      }
      case 'membresias':
        await aplicarMembresias(comoPersona, s.persona_id, s.membresias, hoy)
        return respuesta({ persona_id: s.persona_id })
      case 'desactivar':
      case 'reactivar': {
        if (s.persona_id === quien.user.id) throw new ErrorSolicitud('No puedes desactivar tu propia cuenta.')
        const activa = s.accion === 'reactivar'
        await guardarPersona(comoPersona, { id: s.persona_id, activa }, false)
        // Sin borrar: la cuenta queda bloqueada para entrar mientras esté desactivada.
        const b = await admin.auth.admin.updateUserById(s.persona_id, { ban_duration: activa ? 'none' : '876000h' })
        if (b.error) throw b.error
        return respuesta({ persona_id: s.persona_id, activa })
      }
      case 'restablecer': {
        const temporal = contrasena()
        const r = await admin.auth.admin.updateUserById(s.persona_id, { password: temporal })
        if (r.error) throw r.error
        const marca = await admin.rpc('exigir_cambio_de_contrasena', { usuario: s.persona_id })
        if (marca.error) throw marca.error
        return respuesta({ persona_id: s.persona_id, contrasena_temporal: temporal })
      }
    }
  } catch (e) {
    if (e instanceof ErrorSolicitud) return respuesta({ error: e.message }, e.status)
    console.error('admin-usuarios', e)
    return respuesta({ error: 'No se pudo completar. Inténtalo de nuevo.' }, 500)
  }
})
