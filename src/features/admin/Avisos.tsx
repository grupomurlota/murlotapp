import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { t } from '../../lib/idioma/idioma'

/**
 * Resultado de guardar. Las dos regiones existen desde antes, vacías, para que el lector de pantalla
 * anuncie lo que aparezca en ellas (vacías salen del acomodo, sin `display: none`).
 */
export function AvisosGuardado({ error, exito }: { error: string | null; exito?: string | null }) {
  return (
    <>
      <div role="alert" className="empty:absolute">
        {error ? <Aviso tipo="error" anunciar={false} titulo={error} /> : null}
      </div>
      <div role="status" className="empty:absolute">
        {exito ? <Aviso tipo="exito" anunciar={false} titulo={exito} /> : null}
      </div>
    </>
  )
}

/** Error al cargar. «Volver a cargar» y no «Reintentar»: en Usuarios se confundiría con «Reintentar el bloqueo». */
export function ErrorCarga({ mensaje, ocupado, alReintentar }: { mensaje: string; ocupado?: boolean; alReintentar: () => void }) {
  return (
    <Aviso
      tipo="error"
      titulo={mensaje}
      accion={
        <Boton variante="enlace" ocupado={ocupado} textoOcupado={t('Cargando…')} onClick={alReintentar}>
          {t('Volver a cargar')}
        </Boton>
      }
    />
  )
}
