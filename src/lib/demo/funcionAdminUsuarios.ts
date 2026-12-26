/**
 * Gemelo de la Edge Function `admin-usuarios` en el modo demostración: mismas reglas
 * (`supabase/functions/_shared/usuarios.ts`) y mismo resultado, sobre la base local. Solo admin_app.
 * Las cuentas nuevas quedan solo en este dispositivo, con datos que escribe quien prueba.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import {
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
  type ClientePersonas,
  type ClienteRpc,
} from '../../../supabase/functions/_shared/usuarios'
import type { EjecutorSql } from './baseLocal'
import { ErrorFuncionDemo, registrarFuncionDemo, type ManejadorFuncionDemo } from './funcionesDemo'

const temporal = () => generarContrasenaTemporal((b) => globalThis.crypto.getRandomValues(b))

/**
 * Igual que la Edge Function: los permisos, las personas y las membresías van con el cliente de quien
 * administra (RLS y auditoría); la llave de servicio (aquí `comoServicio`) solo toca auth.users.
 */
async function atender(
  cuerpo: unknown,
  usuarioId: string,
  cliente: SupabaseClient,
  comoServicio: Parameters<ManejadorFuncionDemo>[1]['comoServicio'],
): Promise<unknown> {
  const comoPersona = cliente as unknown as ClienteRpc & ClientePersonas
  if (!(await preguntarALaBase(comoPersona, 'es_admin_app'))) {
    throw new ErrorSolicitud('Solo quien administra la app puede dar de alta o cambiar cuentas.', 403)
  }
  const s = validarSolicitud(cuerpo)

  const ponerContrasena = (db: EjecutorSql, id: string, contrasena: string) =>
    db.query(`update auth.users set encrypted_password = md5(id::text || ':' || $2::text) where id = $1`, [id, contrasena])
  /** Aquí la «cuenta de acceso» es la base local: si falla al cambiarla, se responde como la función ante la duda. */
  const enDuda = (accion: keyof typeof CAMBIO_EN_DUDA) => (e: unknown): never => {
    if (e instanceof ErrorSolicitud) throw e
    throw new ErrorSolicitud(CAMBIO_EN_DUDA[accion], 500, { cause: e })
  }
  const marcarTemporal = (id: string) => async () => {
    await comoServicio((db) => db.query('select public.exigir_cambio_de_contrasena($1::uuid)', [id]))
  }
  /** Pone otra contraseña, que no se devuelve a nadie, y la marca como temporal. */
  const anularContrasena = (id: string) => async () => {
    await comoServicio((db) => ponerContrasena(db, id, temporal()))
    await marcarTemporal(id)()
  }

  switch (s.accion) {
    case 'crear':
    case 'crear_cliente': {
      if (s.accion === 'crear_cliente') await exigirPoderCrearCliente(comoPersona, s.organizacion_id)
      else revisarRolesPedidos(await preguntarALaBase(comoPersona, 'tengo_rol_de_red', { roles: ['direccion'] }), s.membresias)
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
      }).catch(enDuda('crear'))
      try {
        await guardarPersona(comoPersona, { id, nombre: s.nombre, correo: s.usuario, activa: true }, true)
        if (s.accion === 'crear_cliente') await guardarMembresiaCliente(comoPersona, id, s.organizacion_id, s.rol)
        else await guardarMembresias(comoPersona, id, s.membresias, [])
      } catch (e) {
        await comoServicio(async (db) => {
          await db.query('select public.deshacer_alta($1::uuid)', [id])
          await db.query('delete from auth.users where id = $1', [id])
        })
        throw e
      }
      await exigirMarcaTemporal(id, marcarTemporal(id), anularContrasena(id), 'crear')
      await exigirPoderEntregar(comoPersona, id, anularContrasena(id), s.accion === 'crear' ? s.membresias : [])
      return { persona_id: id, usuario: s.usuario, contrasena_temporal: contrasena }
    }
    case 'membresias':
      await guardarMembresias(comoPersona, s.persona_id, s.membresias, s.mostradas)
      return { persona_id: s.persona_id }
    case 'desactivar':
    case 'reactivar': {
      if (s.persona_id === usuarioId) throw new ErrorSolicitud('No puedes desactivar tu propia cuenta.')
      await exigirPoderAdministrar(comoPersona, s.persona_id)
      const activa = s.accion === 'reactivar'
      await guardarPersona(comoPersona, { id: s.persona_id, activa }, false)
      return { persona_id: s.persona_id, activa }
    }
    case 'restablecer': {
      await exigirPoderAdministrar(comoPersona, s.persona_id)
      const contrasena = temporal()
      await comoServicio((db) => ponerContrasena(db, s.persona_id, contrasena)).catch(enDuda('restablecer'))
      await exigirMarcaTemporal(s.persona_id, marcarTemporal(s.persona_id), anularContrasena(s.persona_id), 'restablecer')
      await exigirPoderEntregar(comoPersona, s.persona_id, anularContrasena(s.persona_id))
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
