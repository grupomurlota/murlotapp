import { useMemo, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Cargando } from '../../components/Cargando'
import { EspacioIdioma } from '../../lib/idioma/EspacioIdioma'
import { esSoloCliente, rutaInicio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ContextoPortal } from './contextoPortal'
import { PantallaAviso } from './PantallaAviso'
import { PantallaPortalCerrado } from './PantallaPortalCerrado'
import { useInicioPortal } from './usePortal'

/**
 * Entrada del portal. El equipo se va a su inicio; un cliente pasa cuando la base dice que está abierto y ya
 * aceptó el aviso de privacidad. La pantalla no es la única barrera: cada función del portal lo vuelve a revisar.
 */
export function RequierePortal({ children }: { children: ReactNode }) {
  const { cliente, sesion, roles } = useSesion()
  if (!esSoloCliente(roles)) return <Navigate to={rutaInicio(roles)} replace />
  if (!cliente || !sesion) return null
  return (
    <EspacioIdioma>
      <Puerta key={sesion.user.id} cliente={cliente} uid={sesion.user.id}>
        {children}
      </Puerta>
    </EspacioIdioma>
  )
}

function Puerta({ cliente, uid, children }: { cliente: SupabaseClient; uid: string; children: ReactNode }) {
  const { inicio, fallo, elegida, elegir, revisar } = useInicioPortal(cliente, uid)
  const valor = useMemo(() => {
    if (inicio?.estado !== 'abierto') return null
    const { organizaciones, aviso, contacto } = inicio
    const organizacion = organizaciones.find((o) => o.id === elegida) ?? organizaciones[0]!
    return { portal: { organizacion, organizaciones, elegir }, aviso, contacto, revisar }
  }, [inicio, elegida, elegir, revisar])

  if (valor) return <ContextoPortal value={valor}>{children}</ContextoPortal>
  if (inicio?.estado === 'aviso') return <PantallaAviso cliente={cliente} aviso={inicio.aviso} contacto={inicio.contacto ?? null} revisar={revisar} />
  if (inicio || fallo) return <PantallaPortalCerrado uid={uid} contacto={inicio?.contacto ?? null} sinRespuesta={!inicio} revisar={revisar} />
  return <Cargando pantallaCompleta />
}
