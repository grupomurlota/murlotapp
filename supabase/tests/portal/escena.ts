/**
 * Escena de las pruebas del portal (permisos.portal.test.ts) y la forma de los casos de cada función
 * portal_*. Todo inventado.
 *
 * Una función portal_* nueva lleva su caso en supabase/tests/portal/casos.<tema>.ts, con
 * `export default` de tipo CasosPortal. La prueba junta sola todos los archivos casos.*.ts y falla si a
 * una función le falta su caso.
 */
import type { BaseDePrueba } from '../harness'

export interface EscenaPortal {
  base: BaseDePrueba
  /** Productor con el portal abierto. */
  org: string
  /** Otro productor, también abierto: nada suyo llega a `cliente`. Su nombre lleva MARCA_INTERNA. */
  ajena: string
  /** Socio de Veranda, abierto y con todos sus bloques. */
  orgSocio: string
  /** cliente_admin de `org`. */
  cliente: string
  /** cliente_usuario de `org`. */
  usuario: string
  /** cliente_usuario de `org` que hasta ayer fue de campo en Veranda. */
  exCampo: string
  /** cliente_admin de `orgSocio`. */
  socio: string
  /** cliente_admin de `ajena`. */
  clienteAjeno: string
  /** Dirección, MVZ y Administrador de la app de red, y responsable de Veranda. */
  toda: string
}

export interface Llamada { sql: string; params?: unknown[] }

export interface CasoPortal {
  /** Nombre de la función, sin esquema. */
  funcion: string
  /** Quién la llama con lo suyo. Por omisión, `cliente`. */
  quien?: 'cliente' | 'usuario' | 'socio'
  /** Con su organización o su registro: contesta y nunca trae MARCA_INTERNA. */
  propia: (e: EscenaPortal) => Llamada
  /** Lo mismo con la organización o el registro de `ajena`: se rechaza. */
  ajena: (e: EscenaPortal) => Llamada
  /** Las que usan las políticas de Storage contestan false; las demás, el error 42501. */
  rechaza?: 'error' | 'false'
}

export interface CasosPortal {
  /** Datos propios y ajenos de estos casos. Corre una vez, con la escena ya abierta. */
  sembrar?: (e: EscenaPortal) => Promise<void>
  casos: CasoPortal[]
}
