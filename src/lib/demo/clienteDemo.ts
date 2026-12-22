/**
 * Cliente de demostración con la misma forma que SupabaseClient para lo que usa la app
 * (docs/TECNICO-PILOTO.md §10): from(), schema(), rpc(), auth, storage.from() y functions.invoke().
 *
 * Corre contra la base local PGlite (baseLocal.ts). Cada consulta va en una transacción con
 * `set local role authenticated` (o anon sin sesión) y los claims de la persona: RLS se aplica
 * igual que en Supabase y los errores traen el mismo `code` de PostgreSQL.
 *
 * La app no lo importa directo: src/lib/supabase/cliente.ts lo carga con import() dinámico solo
 * en modo demostración.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { AuthDemo } from './authDemo'
import { obtenerBaseDemo, type BaseDemo, type ContextoSql } from './baseLocal'
import { consultaRpc, consultaTabla, type EntornoConsultas, type InfoFuncion, type InfoTabla } from './consultas'
import { errorDeFuncion, obtenerFuncionDemo, ErrorFuncionDemo, type ErrorFuncionInvocada } from './funcionesDemo'
import { BucketDemo } from './storageDemo'
import { registrarAdminUsuariosDemo } from './funcionAdminUsuarios'

export { CONTRASENA_DEMO } from './authDemo'
export { reiniciarDemo } from './baseLocal'
export { registrarFuncionDemo, ErrorFuncionDemo, type ManejadorFuncionDemo, type ContextoFuncionDemo } from './funcionesDemo'

export interface OpcionesClienteDemo {
  /** Para pruebas: otra base (por ejemplo, en memoria con personas propias). */
  obtenerBase?: () => Promise<BaseDemo>
}

const SERVICIO: ContextoSql = { rol: 'service_role', claims: { role: 'service_role' } }

export function crearClienteDemo(opciones: OpcionesClienteDemo = {}) {
  // Gemelos locales de las Edge Functions del piloto.
  registrarAdminUsuariosDemo()
  const obtenerBase = opciones.obtenerBase ?? obtenerBaseDemo
  const auth = new AuthDemo(obtenerBase)
  const contexto = () => auth.contextoSql()
  const entorno: EntornoConsultas = {
    obtenerBase,
    contexto,
    tablas: new Map<string, InfoTabla>(),
    funciones: new Map<string, InfoFuncion[]>(),
  }

  // Solo public y finanzas, como la Data API del piloto (consultas.ts responde PGRST106 a los demás).
  const esquema = (nombre: string) => ({
    from: (tabla: string) => consultaTabla(entorno, nombre, tabla),
    rpc: (funcion: string, args?: Record<string, unknown>) => consultaRpc(entorno, nombre, funcion, args),
  })

  const cliente = {
    ...esquema('public'),
    schema: esquema,
    auth,
    storage: {
      from: (bucket: string) => new BucketDemo(obtenerBase, contexto, bucket),
    },
    functions: {
      async invoke(
        nombre: string,
        opcionesInvoke: { body?: unknown; headers?: Record<string, string> } = {},
      ): Promise<{ data: unknown; error: ErrorFuncionInvocada | null }> {
        const manejador = obtenerFuncionDemo(nombre)
        if (!manejador) {
          return {
            data: null,
            error: errorDeFuncion(
              'FunctionsRelayError',
              `La función «${nombre}» no tiene manejador en el modo demostración (regístralo con registrarFuncionDemo).`,
              404,
            ),
          }
        }
        try {
          const data = await manejador(opcionesInvoke.body ?? null, {
            usuario: auth.usuarioActual(),
            cliente: cliente as unknown as SupabaseClient,
            headers: opcionesInvoke.headers ?? {},
            // No llames al cliente dentro de comoServicio: la base atiende una cosa a la vez.
            comoServicio: async (fn) => (await obtenerBase()).transaccion(SERVICIO, (tx) => fn(tx)),
          })
          return { data: data ?? null, error: null }
        } catch (error) {
          const status = error instanceof ErrorFuncionDemo ? error.status : 500
          const mensaje = error instanceof Error ? error.message : String(error)
          return { data: null, error: errorDeFuncion('FunctionsHttpError', mensaje, status) }
        }
      },
    },
  }
  return cliente
}

export type ClienteDemo = ReturnType<typeof crearClienteDemo>

let clienteUnico: SupabaseClient | null = null

/** El cliente de demostración de la app (uno por pestaña), con la forma de SupabaseClient. */
export function obtenerClienteDemo(): SupabaseClient {
  // La forma coincide en lo que usa la app (ver docs/TECNICO-PILOTO.md §10), no en todo SupabaseClient.
  clienteUnico ??= crearClienteDemo() as unknown as SupabaseClient
  return clienteUnico
}
