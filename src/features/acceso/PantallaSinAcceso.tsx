import { useState } from 'react'
import { Navigate } from 'react-router'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { espaciosPermitidos } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/**
 * La cuenta existe pero está desactivada, en pausa o no tiene un rol interno vigente
 * (o solo tiene roles del portal, que queda fuera del piloto). En cuanto puede entrar, sale sola.
 */
export function PantallaSinAcceso() {
  const { roles, estadoAcceso, destinoAcceso, revisarAcceso } = useSesion()
  const [revision, setRevision] = useState<'en_curso' | 'sin_cambios' | null>(null)

  if (destinoAcceso === null && espaciosPermitidos(roles).length > 0) return <Navigate to="/" replace />

  async function revisar() {
    setRevision('en_curso')
    await revisarAcceso()
    // Si algo cambió, esta pantalla ya cambió o se fue.
    setRevision('sin_cambios')
  }

  const acciones = (
    <>
      <Boton ancho onClick={() => void revisar()} disabled={revision === 'en_curso'}>
        {revision === 'en_curso' ? 'Revisando…' : 'Revisar otra vez'}
      </Boton>
      <p role="status" className="text-base text-tinta">
        {revision === 'sin_cambios' ? 'Todavía no puedes entrar. Revisa que tengas señal e inténtalo más tarde.' : null}
      </p>
      <EnlaceBoton to="/salir" variante="secundario" ancho>
        Salir
      </EnlaceBoton>
    </>
  )

  // Sin estado (o con «activa»), a esta pantalla solo se llega porque la persona está desactivada.
  const estado = estadoAcceso?.estado ?? 'desactivada'
  if (destinoAcceso === '/sin-acceso' && (estado === 'desactivada' || estado === 'activa')) {
    return (
      <MarcoAcceso titulo="Tu cuenta está desactivada">
        <AvisoPantalla
          mensaje="Por ahora no puedes usar la app."
          detalle="Si crees que es un error, habla con quien administra la app."
          acciones={acciones}
        />
      </MarcoAcceso>
    )
  }
  if (destinoAcceso === '/sin-acceso') {
    return (
      <MarcoAcceso titulo="Tu acceso está en pausa">
        <AvisoPantalla
          icono="pendiente"
          mensaje="Por ahora no puedes usar la app."
          detalle="Habla con quien administra la app para saber qué falta. Después toca «Revisar otra vez»."
          acciones={acciones}
        />
      </MarcoAcceso>
    )
  }
  return (
    <MarcoAcceso titulo="Tu cuenta aún no está lista">
      <AvisoPantalla
        icono="pendiente"
        mensaje="Todavía no tienes un centro ni un rol asignado."
        detalle="Pide a quien administra la app que te asigne tu rol y tu centro. Después toca «Revisar otra vez»."
        acciones={acciones}
      />
    </MarcoAcceso>
  )
}
