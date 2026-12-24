import type { ReactNode } from 'react'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import type { CatalogoCentro } from '../../lib/offline/cache'
import type { Operacion } from '../../lib/offline/operacion'
import { useCatalogoCentro } from '../../lib/offline/useCatalogoCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { CentroResumen } from '../../lib/supabase/tipos'

export interface CatalogoActivo {
  centro: CentroResumen | null
  catalogo: CatalogoCentro | null
  /** Lo guardado de la operación diaria (ver `EstadoCatalogo.operacion`). */
  operacion: Operacion | null
  /** Pantalla que se muestra en lugar del contenido (sin centro, cargando, sin datos). Nulo si ya hay datos. */
  aviso: ReactNode | null
  sincronizando: boolean
  /** La última descarga falló: se ve lo guardado. */
  errorSincronizacion: boolean
}

/**
 * Centro activo y su catálogo guardado en el celular, con los avisos comunes de Centros:
 * sin centro, leyendo el celular, primera vez sin señal y error de descarga sin copia guardada.
 */
export function useCatalogoActivo(): CatalogoActivo {
  const { centroActivo } = useSesion()
  const enLinea = useEnLinea()
  const estado = useCatalogoCentro(centroActivo?.id ?? null)
  const { catalogo, operacion, cargando, sincronizando, errorSincronizacion, sinDatos, reintentar } = estado

  let aviso: ReactNode | null = null
  if (!centroActivo) {
    aviso = (
      <EstadoVacio
        nota="Aún no tienes un centro asignado"
        detalle="Pide a quien administra la app que te asigne a tu centro."
      />
    )
  } else if (cargando) {
    aviso = <Cargando texto="Leyendo lo guardado en tu celular…" />
  } else if (sinDatos && !enLinea) {
    aviso = (
      <EstadoVacio
        nota="Necesitas señal la primera vez"
        detalle="Abre esta pantalla una vez con señal para guardar en tu celular las rutinas, áreas y parvadas de tu centro. Después funciona aunque no haya señal."
      />
    )
  } else if (sinDatos && (sincronizando || !errorSincronizacion)) {
    aviso = <Cargando texto="Descargando los datos de tu centro…" />
  } else if (sinDatos && errorSincronizacion) {
    aviso = (
      <EstadoVacio
        nota="No pudimos descargar los datos de tu centro"
        detalle="Revisa tu señal e inténtalo de nuevo. Necesitas descargarlos una vez para trabajar sin señal."
        accion={
          <Boton onClick={reintentar} tamano="captura">
            Reintentar
          </Boton>
        }
      />
    )
  }

  return { centro: centroActivo, catalogo, operacion, aviso, sincronizando, errorSincronizacion }
}
