import { Boton, EnlaceBoton } from '../../components/Boton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'

/**
 * Entró, pero no se pudieron traer sus datos (rol y centros) y no hay copia en el celular:
 * casi siempre es la señal. No es lo mismo que «no tienes rol».
 */
export function PantallaErrorPerfil() {
  const { reintentarPerfil } = useSesion()
  return (
    <MarcoAcceso titulo="No pudimos cargar tu cuenta">
      <AvisoPantalla
        icono="sinSenal"
        tono="neutro"
        mensaje="Puede ser la señal."
        detalle="Revisa tu conexión y vuelve a intentarlo. Lo que ya guardaste sigue en tu celular."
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
