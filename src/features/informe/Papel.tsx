import { Boton } from '../../components/Boton'
import { t } from '../../lib/idioma/idioma'
import { iphoneInstalado } from '../../lib/instalar'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useModoDemo } from '../demo/contextoDemo'

/** Solo en papel: en pantalla, de qué es lo dice el marco, que no se imprime. Sin `titulo`, solo avisa si es demostración. */
export function EncabezadoImpreso({ titulo }: { titulo?: string }) {
  const modoDemo = useModoDemo()
  if (!titulo && !modoDemo) return null
  return (
    <div className="hidden print:block">
      {titulo ? <p className="font-titulo text-3xl leading-tight font-extrabold text-noche">{titulo}</p> : null}
      {modoDemo ? <p className="text-base">{t('Demostración: datos inventados.')}</p> : null}
    </div>
  )
}

interface Props {
  /** Las fotos a la vista ya terminaron de llegar: así no salen huecos. */
  listas?: boolean
  /** Hay fotos y no están a la vista. */
  sinFotos?: boolean
  /** En el portal se habla de «usted». */
  usted?: boolean
}

/** Imprime lo que está a la vista. */
export function Imprimir({ listas = true, sinFotos = false, usted = false }: Props) {
  const enLinea = useEnLinea()
  if (!enLinea) return null
  // SUPUESTO: la app instalada en iPhone no abre la impresión. No se ha probado en un iPhone.
  if (iphoneInstalado()) {
    return (
      <p className="text-base text-tinta-2 print:hidden">
        {usted
          ? t('Para imprimirlo o guardarlo en PDF, abra la app en Safari o en una computadora.')
          : 'Para imprimirlo o guardarlo en PDF, abre la app en Safari o en una computadora.'}
      </p>
    )
  }
  return (
    <div className="flex flex-col items-start gap-1 print:hidden">
      <Boton variante="secundario" ocupado={!listas} textoOcupado={t('Preparando fotos…')} onClick={() => window.print()}>
        {t('Imprimir o guardar PDF')}
      </Boton>
      {sinFotos ? <p className="text-base text-tinta-2">{t('Las fotos solo salen si están a la vista.')}</p> : null}
    </div>
  )
}
