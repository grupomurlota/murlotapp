import type { CategoriaCaso, UrgenciaCaso } from '../../lib/dominio/casos'
import { PREFIJO_PORTAL, PREFIJO_PORTAL_BORRADOR } from '../../lib/supabase/sesion'

/**
 * El reporte que un cliente escribió y todavía no envía, guardado en su celular por persona y organización. Sin las
 * fotos. Se borra al enviarse, al salir y cuando la organización deja de ser suya. Si se cierra el portal o la sesión
 * vence sola, se queda. SUPUESTO: no se envía solo; la persona lo revisa y toca «Enviar».
 */
export interface BorradorReporte {
  categoria: CategoriaCaso | null
  /** Id de la granja, o que no es de ninguna. */
  granja: string | null
  texto: string
  urgencia: UrgenciaCaso
  /** Cuándo se escribió. */
  fecha: string
  /** El último intento de envío: si se repite igual, lleva los mismos identificadores y no se duplica. */
  intento: IntentoReporte | null
  /** Ese intento no tuvo respuesta: no se sabe si llegó. */
  sinRespuesta: boolean
}

export interface IntentoReporte {
  firma: string
  caso: string
  mensaje: string
}

export const claveReporte = (uid: string, org: string) => `${PREFIJO_PORTAL_BORRADOR}${uid}.${org}`

export function leerReporte(uid: string, org: string): BorradorReporte | null {
  try {
    const b = JSON.parse(localStorage.getItem(claveReporte(uid, org)) ?? 'null') as BorradorReporte | null
    return typeof b?.texto === 'string' ? b : null
  } catch {
    return null
  }
}

/** Las organizaciones con un reporte de esa persona sin enviar en este celular. */
export function reportesSinEnviar(uid: string): string[] {
  const prefijo = claveReporte(uid, '')
  try {
    return Object.keys(localStorage)
      .filter((clave) => clave.startsWith(prefijo))
      .map((clave) => clave.slice(prefijo.length))
      .filter((org) => leerReporte(uid, org))
  } catch {
    return []
  }
}

/** Sin texto, se borra. Falso si no quedó guardado en el celular. */
export function guardarReporte(uid: string, org: string, borrador: BorradorReporte | null): boolean {
  try {
    if (borrador?.texto.trim()) {
      // Ya salió, o se cerró el portal, con un envío a medias: no se vuelve a dejar nada en el celular.
      if (localStorage.getItem(PREFIJO_PORTAL + uid) === null) return false
      localStorage.setItem(claveReporte(uid, org), JSON.stringify(borrador))
      return true
    }
    localStorage.removeItem(claveReporte(uid, org))
  } catch {
    // Almacenamiento lleno o bloqueado: lo escrito solo vive en la pantalla.
  }
  return false
}
