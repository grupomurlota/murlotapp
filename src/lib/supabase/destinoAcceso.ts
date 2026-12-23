/** Pantalla de acceso a la que debe ir la persona, o nulo si puede seguir a su espacio. */
export type DestinoAcceso = '/sin-acceso' | '/cambiar-contrasena' | null

/** Pantallas del acceso: no se recuerdan como el lugar al que se quería llegar. */
export const RUTAS_DE_ACCESO: readonly string[] = ['/entrar', '/salir', '/cambiar-contrasena', '/sin-acceso']

interface DatosAcceso {
  /** Lo que dijo la base; nulo si no se pudo preguntar o si la función todavía no existe. */
  estado: string | null
  /** `app_metadata.must_change_password`. Es de cuando se emitió el token: puede estar atrasada. */
  marcaEnToken: boolean
  personaActiva: boolean | null
  /** No se pudo cargar el perfil y se usa el guardado en el celular, con roles vigentes. */
  usandoCopiaConRoles: boolean
}

/**
 * Único lugar donde se decide la pantalla de acceso, para que dos reglas no se manden una a otra.
 * Si la base dijo el estado, manda. Si no, se usa lo que ya se sabía; sin señal y con el perfil
 * guardado, la marca del token no cierra Centros: se captura con lo guardado hasta que vuelva.
 */
export function destinoDeAcceso({ estado, marcaEnToken, personaActiva, usandoCopiaConRoles }: DatosAcceso): DestinoAcceso {
  // Sin estado o con «activa», el perfil es lo más reciente que se sabe de la persona. En una pausa no:
  // puede ser la copia anterior.
  if ((estado === null || estado === 'activa') && personaActiva === false) return '/sin-acceso'
  if (estado === null) return marcaEnToken && !usandoCopiaConRoles ? '/cambiar-contrasena' : null
  if (estado === 'contrasena_temporal') return '/cambiar-contrasena'
  // Sin persona no hay roles: lo resuelve la ruta de inicio, igual que a quien aún no le dan uno.
  if (estado === 'activa' || estado === 'sin_persona') return null
  return '/sin-acceso'
}
