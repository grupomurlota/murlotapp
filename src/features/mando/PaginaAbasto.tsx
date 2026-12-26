import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { ROLES_PENDIENTES_RED, tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

/** En preparación (RF-MAN-06): el menú ya lo dice; aquí, qué va a tener y a dónde ir mientras. */
export function PaginaAbasto() {
  const { roles } = useSesion()
  return (
    <EstadoVacio
      nota="Todavía no está listo"
      detalle="Aquí vas a ver las existencias de cada centro y lo que hace falta pedir. Mientras tanto, si a un centro le queda poco alimento, sale en Alertas."
      accion={
        <div className="flex flex-wrap gap-3">
          {tieneAlgunRol(roles, ROLES_PENDIENTES_RED) ? (
            <EnlaceBoton variante="secundario" to="/mando/pendientes?tipo=abasto">
              Ver lo que piden los centros
            </EnlaceBoton>
          ) : null}
          <EnlaceBoton variante="secundario" to="/mando/alertas">
            Ver alertas
          </EnlaceBoton>
        </div>
      }
    />
  )
}
