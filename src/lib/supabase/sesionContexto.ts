import { createContext, useContext } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { DestinoAcceso } from './destinoAcceso'
import type { EstadoAcceso } from './estadoAcceso'
import type { RolApp } from './roles'
import type { CentroResumen, Membresia, Persona } from './tipos'

export interface EstadoSesion {
  /** Cliente de Supabase (nulo si falta la configuración). */
  cliente: SupabaseClient | null
  /** true mientras se revisa la sesión guardada o se cargan persona y membresías. */
  cargando: boolean
  sesion: Session | null
  /**
   * true si la sesión es la guardada en el celular y no se pudo renovar por falta de señal.
   * Sirve para abrir Centros sin señal; al volver la señal supabase-js la renueva sola.
   */
  sesionSinConexion: boolean
  persona: Persona | null
  /** No se pudo cargar el perfil (persona, membresías, centros) y no había copia en el celular. */
  errorPerfil: boolean
  /** Vuelve a intentar cargar el perfil. */
  reintentarPerfil: () => void
  /** Solo membresías vigentes. */
  membresias: Membresia[]
  /** Roles sin repetir de las membresías vigentes. */
  roles: RolApp[]
  /** Tiene al menos un rol de red (ve todos los centros). */
  esRolDeRed: boolean
  /** Tiene que cambiar su contraseña temporal antes de seguir (`destinoAcceso` es `/cambiar-contrasena`). */
  mustChangePassword: boolean
  /** Lo último que dijo la base sobre la cuenta. Nulo si no se pudo preguntar o la función aún no existe. */
  estadoAcceso: EstadoAcceso | null
  /** Pantalla de acceso a la que debe ir, o nulo si puede seguir a su espacio. */
  destinoAcceso: DestinoAcceso
  /** Vuelve a preguntar el estado y a cargar el perfil sin pasar por «Cargando». Nunca lanza. */
  revisarAcceso: () => Promise<void>
  /** Centros que la persona puede ver (los filtra la base con sus permisos por fila). Para Mando. */
  centros: CentroResumen[]
  /** Espacio Centros: centros activos donde tiene un rol de centro vigente (ROLES_DE_CENTRO). */
  centrosDeTrabajo: CentroResumen[]
  /**
   * Centro con el que trabaja en el espacio Centros (uno de `centrosDeTrabajo`). Dentro de las pantallas
   * no cambia solo mientras estén abiertas (`useSesionDePantalla`).
   */
  centroActivo: CentroResumen | null
  elegirCentro: (centroId: string) => void
  /** Pide a Supabase una sesión nueva (por ejemplo, tras cambiar la contraseña). */
  refrescarSesion: () => Promise<void>
  salir: () => Promise<void>
}

export const SesionContexto = createContext<EstadoSesion | null>(null)

export function useSesion(): EstadoSesion {
  const valor = useContext(SesionContexto)
  if (!valor) throw new Error('useSesion debe usarse dentro de <SesionProvider>.')
  return valor
}
