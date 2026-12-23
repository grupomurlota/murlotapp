import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'

/** En preparación (RF-MAN-08): el menú ya lo dice; aquí, qué va a tener y a dónde ir mientras. */
export function PaginaReportes() {
  return (
    <EstadoVacio
      nota="Todavía no está listo"
      detalle="Aquí vas a ver el resumen semanal de cada centro. Mientras tanto, los últimos 14 días están en Indicadores."
      accion={
        <EnlaceBoton variante="secundario" to="/mando/indicadores">
          Ver indicadores
        </EnlaceBoton>
      }
    />
  )
}
