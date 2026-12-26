import { useEffect, useState } from 'react'
import { esSoloCliente } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

/** Al equipo se le habla de «tú»; a los clientes, de «usted». */
export type Trato = 'tu' | 'usted'

/**
 * Cómo hablarle a quien tiene la sesión. Con la contraseña temporal o la cuenta desactivada la app no recibe
 * los roles, así que se le pregunta a la base. Nulo mientras no conteste: el texto va sin «tú» ni «usted».
 */
export function useTrato(): Trato | null {
  const { cliente, sesion, roles } = useSesion()
  const uid = sesion?.user.id ?? null
  const sinRoles = roles.length === 0
  const [respuesta, setRespuesta] = useState<{ uid: string; trato: Trato } | null>(null)

  useEffect(() => {
    if (!cliente || !uid || !sinRoles) return
    let activo = true
    const preguntar = async () => {
      const { data, error } = await cliente.rpc('soy_cuenta_de_cliente')
      if (!activo) return
      // Una base sin el portal solo tiene cuentas del equipo.
      if (error?.code === 'PGRST202') setRespuesta({ uid, trato: 'tu' })
      else if (typeof data === 'boolean') setRespuesta({ uid, trato: data ? 'usted' : 'tu' })
    }
    preguntar().catch(() => undefined)
    return () => {
      activo = false
    }
  }, [cliente, uid, sinRoles])

  if (!sinRoles) return esSoloCliente(roles) ? 'usted' : 'tu'
  return respuesta?.uid === uid ? respuesta.trato : null
}
