import { EnlaceBoton } from '../../components/Boton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/**
 * La cuenta existe pero está desactivada o no tiene un rol interno vigente
 * (o solo tiene roles del portal, que queda fuera del piloto).
 */
export function PantallaSinAcceso() {
  const { persona } = useSesion()
  const desactivada = persona?.activa === false
  const salir = (
    <EnlaceBoton to="/salir" variante="secundario" ancho>
      Salir
    </EnlaceBoton>
  )
  if (desactivada) {
    return (
      <MarcoAcceso titulo="Tu cuenta está desactivada">
        <AvisoPantalla
          mensaje="Por ahora no puedes usar la app."
          detalle="Si crees que es un error, habla con quien administra la app."
          acciones={salir}
        />
      </MarcoAcceso>
    )
  }
  return (
    <MarcoAcceso titulo="Tu cuenta aún no está lista">
      <AvisoPantalla
        icono="pendiente"
        mensaje="Todavía no tienes un centro ni un rol asignado."
        detalle="Pide a quien administra la app que te asigne tu rol y tu centro. Después vuelve a entrar."
        acciones={salir}
      />
    </MarcoAcceso>
  )
}
