import { useState, type ReactNode } from 'react'
import { Boton } from '../../../components/Boton'
import { Cargando } from '../../../components/Cargando'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { useOperacionCentro, type Operacion } from '../../../lib/offline/operacion'
import { fechaHoyMexico } from '../../../lib/supabase/tipos'
import { useCatalogoActivo, type CatalogoActivo } from '../useCatalogoActivo'

export interface OperacionActiva extends CatalogoActivo {
  operacion: Operacion | null
  hoy: string
  /**
   * Qué mostrar en lugar de una lista de la operación mientras no haya nada guardado en el celular
   * (leyendo, descargando, sin señal o con error). Nulo si ya se puede confiar en que «no hay» es que no hay.
   */
  avisoOperacion: ReactNode | null
}

/** Centro activo, su catálogo y su operación diaria guardada en el celular (sirve sin señal). */
export function useOperacionActiva(): OperacionActiva {
  const activo = useCatalogoActivo()
  const [hoy] = useState(fechaHoyMexico)
  const { operacion, sincronizando, error, reintentar } = useOperacionCentro(activo.centro?.id ?? null, hoy)

  let avisoOperacion: ReactNode | null = null
  if (operacion === null) avisoOperacion = <Cargando texto="Leyendo lo guardado en tu celular…" />
  else if (operacion.sincronizadoEn === null) {
    if (sincronizando) avisoOperacion = <Cargando texto="Descargando los datos de tu centro…" />
    else if (error) {
      avisoOperacion = (
        <EstadoVacio
          nota="No pudimos descargar estos datos"
          detalle="Revisa tu señal e inténtalo de nuevo."
          accion={
            <Boton variante="secundario" tamano="captura" onClick={reintentar}>
              Volver a intentar
            </Boton>
          }
        />
      )
    } else {
      avisoOperacion = <EstadoVacio nota="Necesitas señal la primera vez" detalle="Abre esta pantalla con señal para guardar estos datos en tu celular." />
    }
  }
  return { ...activo, operacion, hoy, avisoOperacion }
}
