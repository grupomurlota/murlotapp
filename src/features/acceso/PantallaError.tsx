import { Boton } from '../../components/Boton'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/** Error inesperado al mostrar una pantalla. Lo capturado en el celular no se pierde. */
export function PantallaError() {
  return (
    <MarcoAcceso titulo="Algo salió mal">
      <AvisoPantalla
        mensaje="Esta pantalla no se pudo abrir."
        detalle="Lo que ya guardaste en tu celular sigue ahí. Vuelve a intentarlo."
        acciones={
          <Boton ancho tamano="captura" onClick={() => window.location.assign('/')}>
            Volver al inicio
          </Boton>
        }
      />
    </MarcoAcceso>
  )
}
