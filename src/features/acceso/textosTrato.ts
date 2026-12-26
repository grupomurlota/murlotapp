import type { Trato } from './useTrato'

/** `neutro`: todavía no se sabe si la cuenta es del equipo o de un cliente. */
type PorTrato<T> = Record<Trato | 'neutro', T>

interface TextosContrasena {
  titulo: string
  temporal: string
  elegir: string
  vence: (fecha: string) => string
  repetir: string
  guardada: string
  terminar: string
  vencida: string
  vencidaDetalle: string
}

export const TEXTOS_CONTRASENA: PorTrato<TextosContrasena> = {
  tu: {
    titulo: 'Cambia tu contraseña',
    temporal: 'Tu contraseña es temporal. Elige una nueva que solo tú conozcas.',
    elegir: 'Elige una contraseña nueva que solo tú conozcas.',
    vence: (fecha) => `Cámbiala antes del ${fecha}.`,
    repetir: 'Escríbela otra vez',
    guardada: 'Tu contraseña nueva ya quedó guardada.',
    terminar: 'Toca «Guardar contraseña» para terminar.',
    vencida: 'Pide otra contraseña temporal',
    vencidaDetalle: 'Cuando la tengas, sal y vuelve a entrar con ella. Lo que ya guardaste sigue en tu celular.',
  },
  usted: {
    titulo: 'Cambie su contraseña',
    temporal: 'Su contraseña es temporal. Elija una nueva que solo usted conozca.',
    elegir: 'Elija una contraseña nueva que solo usted conozca.',
    vence: (fecha) => `Cámbiela antes del ${fecha}.`,
    repetir: 'Escríbala otra vez',
    guardada: 'Su contraseña nueva ya quedó guardada.',
    terminar: 'Toque «Guardar contraseña» para terminar.',
    vencida: 'Pida otra contraseña temporal',
    vencidaDetalle: 'Cuando la tenga, salga y vuelva a entrar con ella.',
  },
  neutro: {
    titulo: 'Cambio de contraseña',
    temporal: 'La contraseña es temporal. Hay que elegir una nueva y no compartirla.',
    elegir: 'La contraseña nueva no se comparte con nadie.',
    vence: (fecha) => `Vence el ${fecha}.`,
    repetir: 'Contraseña nueva, otra vez',
    guardada: 'La contraseña nueva ya quedó guardada.',
    terminar: 'Falta tocar «Guardar contraseña» para terminar.',
    vencida: 'Contraseña temporal vencida',
    vencidaDetalle: 'Con la nueva hay que salir y volver a entrar.',
  },
}

interface TextosSinAcceso {
  sinUso: string
  sinCambios: string
  desactivada: string
  desactivadaDetalle: string
  pausa: string
  pausaDetalle: string
  sinRol: string
  sinRolMensaje: string
  sinRolDetalle: string
}

export const TEXTOS_SIN_ACCESO: PorTrato<TextosSinAcceso> = {
  tu: {
    sinUso: 'Por ahora no puedes usar la app.',
    sinCambios: 'Todavía no puedes entrar. Revisa que tengas señal e inténtalo más tarde.',
    desactivada: 'Tu cuenta está desactivada',
    desactivadaDetalle: 'Si crees que es un error, habla con quien administra la app.',
    pausa: 'Tu acceso está en pausa',
    pausaDetalle: 'Habla con quien administra la app para saber qué falta. Después toca «Revisar otra vez».',
    sinRol: 'Tu cuenta aún no está lista',
    sinRolMensaje: 'Todavía no tienes un centro ni un rol asignado.',
    sinRolDetalle: 'Pide a quien administra la app que te asigne tu rol y tu centro. Después toca «Revisar otra vez».',
  },
  usted: {
    sinUso: 'Por ahora no puede usar el portal.',
    sinCambios: 'Todavía no puede entrar. Revise que tenga señal e inténtelo más tarde.',
    desactivada: 'Su cuenta está desactivada',
    desactivadaDetalle: 'Si cree que es un error, hable con su contacto en Grupo Murlota.',
    pausa: 'Su acceso está en pausa',
    pausaDetalle: 'Hable con su contacto en Grupo Murlota para saber qué falta. Después toque «Revisar otra vez».',
    sinRol: 'Su cuenta aún no está lista',
    sinRolMensaje: 'Falta ligarla con su organización.',
    sinRolDetalle: 'Hable con su contacto en Grupo Murlota. Después toque «Revisar otra vez».',
  },
  neutro: {
    sinUso: 'Por ahora no se puede usar la app con esta cuenta.',
    sinCambios: 'Todavía no se puede entrar. Puede ser la señal.',
    desactivada: 'Cuenta desactivada',
    desactivadaDetalle: 'Si es un error, Grupo Murlota puede reactivarla.',
    pausa: 'Acceso en pausa',
    pausaDetalle: 'En Grupo Murlota pueden decir qué falta.',
    sinRol: 'La cuenta aún no está lista',
    sinRolMensaje: 'Faltan los permisos.',
    sinRolDetalle: 'En Grupo Murlota pueden darlos.',
  },
}
