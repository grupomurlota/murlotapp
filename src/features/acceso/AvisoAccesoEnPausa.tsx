import { useLocation, useNavigate } from 'react-router'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { useSesion } from '../../lib/supabase/sesionContexto'

/**
 * Aviso de Centros cuando la cuenta queda en pausa con la pantalla abierta: no la quita, para que la
 * persona termine lo que está escribiendo. La guarda la lleva a la pantalla de acceso con su siguiente
 * navegación o con este botón.
 *
 * Va en la franja fija, así que solo lleva una línea corta y el botón: con el teclado abierto no debe
 * tapar el campo. El resto lo dice `DetalleAccesoEnPausa`. Los contenedores con `role="status"` siempre
 * están, para que el lector de pantalla anuncie el aviso cuando aparece.
 *
 * En noche, como la franja «Sin señal»: el amarillo es solo del botón principal (docs/05 §3).
 */
export function AvisoAccesoEnPausa() {
  const { destinoAcceso } = useSesion()
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const temporal = destinoAcceso === '/cambiar-contrasena'
  return (
    <div
      className={
        destinoAcceso ? 'flex items-center justify-between gap-3 border-t border-white/25 bg-noche px-4 py-1.5 text-white' : undefined
      }
    >
      {/* A 320 px primero baja de renglón el texto y después el botón; ninguno tapa al otro. */}
      <div role="status" className="shrink-999">
        {destinoAcceso ? (
          <p className="flex items-center gap-2 text-base leading-tight font-bold">
            <Icono nombre="alertas" className="size-5 shrink-0" />
            <span>{temporal ? 'Contraseña temporal' : 'Acceso en pausa'}</span>
          </p>
        ) : null}
      </div>
      {destinoAcceso ? (
        <Boton
          variante="secundario"
          sobre="noche"
          tamano="captura"
          className="px-3!"
          onClick={() => void navegar(destinoAcceso, { state: { desde: pathname } })}
        >
          {temporal ? 'Cambiar contraseña' : 'Ver mi acceso'}
        </Boton>
      ) : null}
    </div>
  )
}

/** Lo que conviene hacer antes de salir de la pantalla. Va debajo de la franja fija y se desplaza con la página. */
export function DetalleAccesoEnPausa() {
  const { destinoAcceso } = useSesion()
  return (
    <div role="status">
      {destinoAcceso ? (
        <p className="border-b-2 border-linea px-4 py-3 text-base text-tinta">
          Antes de salir de esta pantalla, guarda o anota lo que estás escribiendo. Las capturas guardadas siguen en tu celular.
        </p>
      ) : null}
    </div>
  )
}
