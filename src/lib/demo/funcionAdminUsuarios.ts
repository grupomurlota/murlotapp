/**
 * Gemelo de la Edge Function `admin-usuarios` en el modo demostración: mismas reglas
 * (`supabase/functions/_shared/usuarios.ts`) y mismo resultado, sobre la base local. Solo admin_app.
 * Las cuentas nuevas quedan solo en este dispositivo, con datos que escribe quien prueba.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ErrorSolicitud,
  aplicarMembresias,
  esAdminApp,
  generarContrasenaTemporal,
  guardarPersona,
  revisarRestablecer,
  revisarRolesPedidos,
  validarSolicitud,
  type MembresiaLeida,
  type SolicitudUsuarios,
} from '../../../supabase/functions/_shared/usuarios'
import { ErrorFuncionDemo, registrarFuncionDemo, type ManejadorFuncionDemo } from './funcionesDemo'

const temporal = () => generarContrasenaTemporal((b) => globalThis.crypto.getRandomValues(b))

const SQL_MEMBRESIAS = 'select rol::text, centro_id, desde::text, hasta::text from public.membresias where persona_id = $1'

type Tablas = Parameters<typeof aplicarMembresias>[0] & Parameters<typeof guardarPersona>[0]

/**
 * Igual que la Edge Function: la llave de servicio (aquí `comoServicio`) solo para revisar quién
 * llama y tocar auth.users; personas y membresías con el cliente de quien administra (RLS y auditoría).
 */
async function atender(
  cuerpo: unknown,
  usuarioId: string,
  cliente: SupabaseClient,
  comoServicio: Parameters<ManejadorFuncionDemo>[1]['comoServicio'],
): Promise<unknown> {
  const tablas = cliente as unknown as Tablas
  const { s, hoy, propias } = await comoServicio(async (db) => {
    const hoy = (await db.query<{ h: string }>(`select public.hoy_mx()::text as h`)).rows[0]!.h
    const activa = (await db.query<{ activa: boolean }>('select activa from public.personas where id = $1', [usuarioId])).rows[0]?.activa
    const propias = (await db.query<MembresiaLeida>(SQL_MEMBRESIAS, [usuarioId])).rows
    if (!activa || !esAdminApp(propias, hoy)) throw new ErrorSolicitud('Solo quien administra la app puede dar de alta o cambiar cuentas.', 403)
    return { s: validarSolicitud(cuerpo) as SolicitudUsuarios, hoy, propias }
  })

  switch (s.accion) {
    case 'crear': {
      revisarRolesPedidos(propias, s.membresias, hoy)
      const id = globalThis.crypto.randomUUID()
      const contrasena = temporal()
      await comoServicio(async (db) => {
        if ((await db.query('select 1 from auth.users where lower(email) = $1', [s.usuario])).rows.length) {
          throw new ErrorSolicitud('Ya existe una cuenta con ese correo o usuario.', 409)
        }
        await db.query(
          `insert into auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
           values ($1::uuid, $2, md5($1::text || ':' || $3::text), $4::jsonb, $5::jsonb)`,
          [id, s.usuario, contrasena, JSON.stringify({ provider: 'email', providers: ['email'] }), JSON.stringify({ nombre: s.nombre })],
        )
      })
      try {
        await guardarPersona(tablas, { id, nombre: s.nombre, correo: s.usuario, activa: true }, true)
        await aplicarMembresias(tablas, id, s.membresias, hoy)
      } catch (e) {
        await comoServicio(async (db) => {
          await db.query('select public.deshacer_alta($1::uuid)', [id])
          await db.query('delete from auth.users where id = $1', [id])
        })
        throw e
      }
      await comoServicio((db) => db.query('select public.exigir_cambio_de_contrasena($1::uuid)', [id]))
      return { persona_id: id, usuario: s.usuario, contrasena_temporal: contrasena }
    }
    case 'membresias':
      await aplicarMembresias(tablas, s.persona_id, s.membresias, hoy)
      return { persona_id: s.persona_id }
    case 'desactivar':
    case 'reactivar': {
      if (s.persona_id === usuarioId) throw new ErrorSolicitud('No puedes desactivar tu propia cuenta.')
      const activa = s.accion === 'reactivar'
      await guardarPersona(tablas, { id: s.persona_id, activa }, false)
      return { persona_id: s.persona_id, activa }
    }
    case 'restablecer': {
      const contrasena = temporal()
      await comoServicio(async (db) => {
        revisarRestablecer(propias, (await db.query<MembresiaLeida>(SQL_MEMBRESIAS, [s.persona_id])).rows, hoy)
        await db.query(`update auth.users set encrypted_password = md5(id::text || ':' || $2::text) where id = $1`, [s.persona_id, contrasena])
        await db.query('select public.exigir_cambio_de_contrasena($1::uuid)', [s.persona_id])
      })
      return { persona_id: s.persona_id, contrasena_temporal: contrasena }
    }
  }
}

export const manejadorAdminUsuarios: ManejadorFuncionDemo = async (cuerpo, { usuario, cliente, comoServicio }) => {
  if (!usuario) throw new ErrorFuncionDemo('Necesitas entrar a la app.', 401)
  try {
    return await atender(cuerpo, usuario.id, cliente, comoServicio)
  } catch (e) {
    if (e instanceof ErrorSolicitud) throw new ErrorFuncionDemo(e.message, e.status)
    throw e
  }
}

let registrada = false
/** Registra el gemelo (idempotente). Lo llama el cliente de demostración al crearse. */
export function registrarAdminUsuariosDemo(): void {
  if (registrada) return
  registrada = true
  registrarFuncionDemo('admin-usuarios', manejadorAdminUsuarios)
}
