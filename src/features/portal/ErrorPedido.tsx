import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { t } from '../../lib/idioma/idioma'

interface Props {
  /** Lo que se pidió, en plural y ya en el idioma de la pantalla: `t('sus solicitudes')`. */
  que: string
  pedido: { datos: unknown; error: string | null; enLinea: boolean; recargar: () => void }
}

/** No llegaron los datos de una pantalla del portal (`usePedidoPortal`). */
export function ErrorPedido({ que, pedido: { datos, error, enLinea, recargar } }: Props) {
  // Con datos en pantalla y sin señal, la franja de arriba ya lo dice.
  if (!error || (!enLinea && datos)) return null
  return (
    <Aviso
      tipo="error"
      icono={enLinea ? undefined : 'sinSenal'}
      accion={
        enLinea ? (
          <Boton variante="enlace" onClick={recargar}>
            {t('Intentar otra vez')}
          </Boton>
        ) : undefined
      }
    >
      {enLinea ? t('No pudimos traer {que}.', { que }) : t('Cuando vuelva la señal traeremos {que}.', { que })}
    </Aviso>
  )
}
