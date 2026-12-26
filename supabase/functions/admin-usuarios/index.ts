// Edge Function «admin-usuarios» (RF-ACC-05, docs/07 §4): alta de cuentas, roles, baja y
// contraseña temporal. SOLO la puede usar quien tiene el rol admin_app.
//
// Corre en Supabase (Deno). La llave secreta la pone Supabase en el entorno de la función
// (ver _shared/llaves.ts); nunca está en el repositorio ni en la app.
// Despliegue: `supabase functions deploy admin-usuarios` (ver supabase/APLICAR.md).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { llavePublica, llaveServicio } from '../_shared/llaves.ts'
import {
  authEnDuda,
  CAMBIO_EN_DUDA,
  ErrorSolicitud,
  exigirMarcaTemporal,
  exigirPoderAdministrar,
  exigirPoderCrearCliente,
  exigirPoderEntregar,
  generarContrasenaTemporal,
  guardarMembresiaCliente,
  guardarMembresias,
  guardarPersona,
  preguntarALaBase,
  revisarRolesPedidos,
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

/** La persona ya cambió y falta la cuenta de acceso: qué falta y cómo repetirlo desde la pantalla. */
const SIN_BLOQUEO = {
  desactivar: 'La cuenta quedó desactivada en la lista, pero falta bloquear su entrada. Toca «Reintentar el bloqueo».',
  reactivar: 'La cuenta quedó activa en la lista, pero falta desbloquear su entrada: todavía no puede entrar. Toca «Reintentar el desbloqueo».',
}

const contrasena = () => generarContrasenaTemporal((b) => crypto.getRandomValues(b))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return respuesta({ error: 'Método no permitido.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const publica = llavePublica((n) => Deno.env.get(n))
  const servicio = llaveServicio((n) => Deno.env.get(n))
  if (!url || !publica || !servicio) return respuesta({ error: 'La función no está configurada.' }, 500)

  // 1. ¿Quién llama? (con su propio token)
  const autorizacion = req.headers.get('Authorization') ?? ''
  const comoPersona = createClient(url, publica, { global: { headers: { Authorization: autorizacion } }, auth: { persistSession: false } })
  const { data: quien } = await comoPersona.auth.getUser()
  if (!quien?.user) return respuesta({ error: 'Necesitas entrar a la app.' }, 401)

  const responderError = (e: unknown) => {
    if (e instanceof ErrorSolicitud) {
      if (e.status >= 500) console.error('admin-usuarios', e.cause)
      return respuesta({ error: e.message }, e.status)
    }
    console.error('admin-usuarios', e)
    return respuesta({ error: 'No se pudo completar. Inténtalo de nuevo.' }, 500)
  }

  // 2. Solo admin_app con su persona activa. Lo decide la base, con el cliente de quien llama.
  try {
    if (!(await preguntarALaBase(comoPersona, 'es_admin_app'))) {
      return respuesta({ error: 'Solo quien administra la app puede dar de alta o cambiar cuentas.' }, 403)
    }
  } catch (e) {
    return responderError(e)
  }

  // Llave de servicio: solo para las cuentas de Auth y sus marcas, después de que la base dijo que sí.
  const admin = createClient(url, servicio, { auth: { persistSession: false } })

  const marcarTemporal = (id: string) => async () => {
    const marca = await admin.rpc('exigir_cambio_de_contrasena', { usuario: id })
    if (marca.error) throw marca.error
  }
  /** Pone otra contraseña, que no se devuelve a nadie, y la marca como temporal. */
  const anularContrasena = (id: string) => async () => {
    const r = await admin.auth.admin.updateUserById(id, { password: contrasena() })
    if (r.error) throw r.error
    await marcarTemporal(id)()
  }

  try {
    const s = validarSolicitud(await req.json().catch(() => null))
    switch (s.accion) {
      case 'crear':
      case 'crear_cliente': {
        if (s.accion === 'crear_cliente') await exigirPoderCrearCliente(comoPersona, s.organizacion_id)
        else revisarRolesPedidos(await preguntarALaBase(comoPersona, 'tengo_rol_de_red', { roles: ['direccion'] }), s.membresias)
        const temporal = contrasena()
        const { data: creado, error } = await admin.auth.admin.createUser({
          email: s.usuario,
          password: temporal,
          email_confirm: true,
          user_metadata: { nombre: s.nombre },
          app_metadata: { must_change_password: true },
        })
        if (error && authEnDuda(error)) throw new ErrorSolicitud(CAMBIO_EN_DUDA.crear, 500, { cause: error })
        if (error || !creado.user) {
          const ya = /already|registered|exists/i.test(error?.message ?? '')
          throw new ErrorSolicitud(ya ? 'Ya existe una cuenta con ese correo o usuario.' : 'No se pudo crear la cuenta.', ya ? 409 : 400)
        }
        const id = creado.user.id
        try {
          // Persona y roles con el cliente de quien administra: aplican RLS y auditoría.
          await guardarPersona(comoPersona, { id, nombre: s.nombre, correo: s.usuario, activa: true }, true)
          if (s.accion === 'crear_cliente') await guardarMembresiaCliente(comoPersona, id, s.organizacion_id, s.rol)
          else await guardarMembresias(comoPersona, id, s.membresias, [])
        } catch (e) {
          // Sin persona la cuenta no sirve: se quita para poder repetir el alta.
          const perfil = await admin.rpc('deshacer_alta', { usuario: id })
          const cuenta = await admin.auth.admin.deleteUser(id)
          if (perfil.error || cuenta.error) console.error('admin-usuarios: no se pudo deshacer el alta', id, perfil.error, cuenta.error)
          throw e
        }
        await exigirMarcaTemporal(id, marcarTemporal(id), anularContrasena(id), 'crear')
        await exigirPoderEntregar(comoPersona, id, anularContrasena(id), s.accion === 'crear' ? s.membresias : [])
        return respuesta({ persona_id: id, usuario: s.usuario, contrasena_temporal: temporal })
      }
      case 'membresias':
        await guardarMembresias(comoPersona, s.persona_id, s.membresias, s.mostradas)
        return respuesta({ persona_id: s.persona_id })
      case 'desactivar':
      case 'reactivar': {
        if (s.persona_id === quien.user.id) throw new ErrorSolicitud('No puedes desactivar tu propia cuenta.')
        await exigirPoderAdministrar(comoPersona, s.persona_id)
        const activa = s.accion === 'reactivar'
        await guardarPersona(comoPersona, { id: s.persona_id, activa }, false)
        // Sin borrar: la cuenta queda bloqueada para entrar mientras esté desactivada.
        const b = await admin.auth.admin.updateUserById(s.persona_id, { ban_duration: activa ? 'none' : '876000h' })
        if (b.error) throw new ErrorSolicitud(SIN_BLOQUEO[s.accion], 500, { cause: b.error })
        return respuesta({ persona_id: s.persona_id, activa })
      }
      case 'restablecer': {
        await exigirPoderAdministrar(comoPersona, s.persona_id)
        const temporal = contrasena()
        const r = await admin.auth.admin.updateUserById(s.persona_id, { password: temporal })
        if (r.error) throw authEnDuda(r.error) ? new ErrorSolicitud(CAMBIO_EN_DUDA.restablecer, 500, { cause: r.error }) : r.error
        await exigirMarcaTemporal(s.persona_id, marcarTemporal(s.persona_id), anularContrasena(s.persona_id), 'restablecer')
        await exigirPoderEntregar(comoPersona, s.persona_id, anularContrasena(s.persona_id))
        return respuesta({ persona_id: s.persona_id, contrasena_temporal: temporal })
      }
    }
  } catch (e) {
    return responderError(e)
  }
})
