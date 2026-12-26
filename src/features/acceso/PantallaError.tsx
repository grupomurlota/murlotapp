import { Boton } from '../../components/Boton'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/** Error inesperado al mostrar una pantalla. Lo capturado en el celular no se pierde. Sale en Centros, Mando y el portal: va sin «tú» ni «usted». */
export function PantallaError() {
  return (
    <MarcoAcceso titulo="Algo salió mal">
      <AvisoPantalla
        mensaje="Esta pantalla no se pudo abrir."
        detalle="Lo que ya se guardó en el celular sigue ahí. Se puede volver a intentar."
        acciones={
          <Boton ancho tamano="captura" onClick={() => window.location.assign('/')}>
            Volver al inicio
          </Boton>
        }
      />
    </MarcoAcceso>
  )
}
