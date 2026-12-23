import { useMemo, useState } from 'react'
import { ROLES_DE_CENTRO } from '../../lib/supabase/roles'
import type { EstadoSesion } from '../../lib/supabase/sesionContexto'
import type { CentroResumen, Membresia } from '../../lib/supabase/tipos'

/** Centro con el que una persona está trabajando y sus membresías al verlo por última vez. */
interface EnUso {
  uid: string
  /** Pantalla de Centros abierta, o nulo si está en otra parte de la app. */
  ruta: string | null
  centro: CentroResumen
  membresias: Membresia[]
}

/**
 * La sesión tal como la ven las pantallas: cargar de nuevo el perfil no cambia el centro en uso de una
 * pantalla abierta, que puede tener algo escrito.
 *
 * - Mientras el centro siga entre los de la persona, sigue en uso aunque llegue otro que va antes.
 * - Si ya no está (sin rol ahí, centro inactivo), se conserva con sus roles hasta la siguiente
 *   navegación. La base de datos sigue decidiendo qué se puede guardar.
 * - Solo la persona lo cambia antes, con `elegirCentro`.
 */
export function useSesionDePantalla(sesion: EstadoSesion, ruta: string | null): EstadoSesion {
  const [enUso, setEnUso] = useState<EnUso | null>(null)
  const uid = sesion.sesion?.user?.id ?? null
  const mio = enUso !== null && enUso.uid === uid ? enUso : null
  const enLista = mio ? (sesion.centrosDeTrabajo.find((c) => c.id === mio.centro.id) ?? null) : null
  const retirado = mio !== null && enLista === null && ruta !== null && mio.ruta === ruta ? mio : null

  if (!retirado) {
    const centro = enLista ?? sesion.centroActivo
    if (!uid || !centro) {
      if (enUso) setEnUso(null)
    } else if (!mio || mio.ruta !== ruta || mio.centro !== centro || mio.membresias !== sesion.membresias) {
      setEnUso({ uid, ruta, centro, membresias: sesion.membresias })
    }
  }

  return useMemo(() => {
    // Al soltar el centro en uso queda el que eligió la persona.
    const elegirCentro = (centroId: string) => {
      if (centroId === retirado?.centro.id) return
      sesion.elegirCentro(centroId)
      setEnUso(null)
    }
    if (!retirado) return { ...sesion, centroActivo: enLista ?? sesion.centroActivo, elegirCentro }
    const { centro } = retirado
    const suyas = retirado.membresias.filter((m) => m.centro_id === centro.id && ROLES_DE_CENTRO.includes(m.rol))
    return {
      ...sesion,
      centroActivo: centro,
      centrosDeTrabajo: [...sesion.centrosDeTrabajo, centro],
      membresias: [...sesion.membresias, ...suyas],
      roles: [...new Set([...sesion.roles, ...suyas.map((m) => m.rol)])],
      elegirCentro,
    }
  }, [sesion, enLista, retirado])
}
