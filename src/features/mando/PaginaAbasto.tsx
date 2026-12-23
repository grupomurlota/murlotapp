import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'

/** En preparación (RF-MAN-06): el menú ya lo dice; aquí, qué va a tener y a dónde ir mientras. */
export function PaginaAbasto() {
  return (
    <EstadoVacio
      nota="Todavía no está listo"
      detalle="Aquí vas a ver las existencias de cada centro y lo que hace falta pedir. Mientras tanto, si a un centro le queda poco alimento, sale en Alertas."
      accion={
        <EnlaceBoton variante="secundario" to="/mando/alertas">
          Ver alertas
        </EnlaceBoton>
      }
    />
  )
}
