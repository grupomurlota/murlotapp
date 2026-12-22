/**
 * Registro de manejadores locales para `functions.invoke()` en el modo demostración.
 *
 * Cada Edge Function nueva registra aquí su manejador (docs/TECNICO-PILOTO.md §10):
 *
 *   registrarFuncionDemo('admin-usuarios', async (body, { usuario, comoServicio }) => { ... })
 *
 * El manejador recibe el cuerpo y un contexto con la persona que llama (o null), el cliente de
 * demostración (con los permisos de esa persona) y `comoServicio`, que corre SQL como la llave de
 * servicio (service_role, se salta RLS), igual que una Edge Function. Lo que regresa es `data`;
 * si lanza un error, `invoke` responde `{ data: null, error }` como supabase-js.
 *
 * Este módulo no carga PGlite: se puede importar desde cualquier parte.
 */
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { EjecutorSql } from './baseLocal'

export interface ContextoFuncionDemo {
  usuario: User | null
  cliente: SupabaseClient
  headers: Record<string, string>
  /** Corre fn en una transacción como service_role (sin RLS). */
  comoServicio<T>(fn: (db: EjecutorSql) => Promise<T>): Promise<T>
}

export type ManejadorFuncionDemo = (body: unknown, contexto: ContextoFuncionDemo) => unknown

/** Error que puede lanzar un manejador para responder con otro código HTTP (por omisión, 400). */
export class ErrorFuncionDemo extends Error {
  readonly status: number

  constructor(mensaje: string, status = 400) {
    super(mensaje)
    this.name = 'ErrorFuncionDemo'
    this.status = status
  }
}

const registro = new Map<string, ManejadorFuncionDemo>()

/** Registra (o reemplaza) el manejador local de una Edge Function. Regresa cómo quitarlo. */
export function registrarFuncionDemo(nombre: string, manejador: ManejadorFuncionDemo): () => void {
  registro.set(nombre, manejador)
  return () => {
    if (registro.get(nombre) === manejador) registro.delete(nombre)
  }
}

export function obtenerFuncionDemo(nombre: string): ManejadorFuncionDemo | undefined {
  return registro.get(nombre)
}

/** Error con la forma de FunctionsHttpError de supabase-js (`context` es la respuesta). */
export interface ErrorFuncionInvocada {
  name: 'FunctionsHttpError' | 'FunctionsRelayError'
  message: string
  context: Response | { status: number }
}

export function errorDeFuncion(
  nombre: ErrorFuncionInvocada['name'],
  mensaje: string,
  status: number,
): ErrorFuncionInvocada {
  const context =
    typeof Response === 'function'
      ? new Response(JSON.stringify({ error: mensaje }), { status, headers: { 'Content-Type': 'application/json' } })
      : { status }
  return { name: nombre, message: mensaje, context }
}
