import { Boton, EnlaceBoton } from '../../components/Boton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/**
 * Entró, pero no se pudieron traer sus datos (rol y centros) y no hay copia en el celular:
 * casi siempre es la señal. No es lo mismo que «no tienes rol». Como no se sabe si es un cliente, va sin «tú» ni «usted».
 */
export function PantallaErrorPerfil() {
  const { reintentarPerfil } = useSesion()
  return (
    <MarcoAcceso titulo="No pudimos cargar la cuenta">
      <AvisoPantalla
        icono="sinSenal"
        tono="neutro"
        mensaje="Puede ser la señal."
        detalle="Con conexión se puede volver a intentar. Lo que ya se guardó sigue en el celular."
        acciones={
          <>
            <Boton ancho tamano="captura" onClick={reintentarPerfil}>
              Reintentar
            </Boton>
            <EnlaceBoton to="/salir" variante="secundario" tamano="captura" ancho>
              Salir
            </EnlaceBoton>
          </>
        }
      />
    </MarcoAcceso>
  )
}
