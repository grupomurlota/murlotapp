import { useLocation, useNavigate } from 'react-router'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { useSesion } from '../../lib/supabase/sesionContexto'

/**
 * Aviso fijo de Centros cuando la cuenta queda en pausa con la pantalla abierta: no la quita, para
 * que la persona termine lo que está escribiendo. La guarda la lleva a la pantalla de acceso con su
 * siguiente navegación o con este botón. El contenedor siempre está para que el lector de pantalla
 * anuncie el aviso cuando aparece.
 */
export function AvisoAccesoEnPausa() {
  const { destinoAcceso } = useSesion()
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const temporal = destinoAcceso === '/cambiar-contrasena'
  return (
    <div className={destinoAcceso ? 'flex flex-col gap-2 border-b-2 border-yema-texto bg-yema px-4 py-3 text-yema-texto' : undefined}>
      <div role="status" aria-live="polite">
        {destinoAcceso ? (
          <p className="flex items-start gap-2 text-base font-semibold">
            <Icono nombre="alertas" className="mt-0.5 size-5 shrink-0" />
            <span>
              {temporal ? 'Tienes una contraseña temporal: cámbiala para seguir.' : 'Tu acceso está en pausa.'} Guarda primero lo que estás
              escribiendo; lo guardado sigue en tu celular.
            </span>
          </p>
        ) : null}
      </div>
      {destinoAcceso ? (
        <Boton ancho tamano="captura" onClick={() => void navegar(destinoAcceso, { state: { desde: pathname } })}>
          {temporal ? 'Cambiar contraseña' : 'Ver mi acceso'}
        </Boton>
      ) : null}
    </div>
  )
}
