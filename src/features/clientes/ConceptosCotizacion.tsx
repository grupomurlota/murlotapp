import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { cantidadConUnidad, enPesos, type ConceptoCotizacion } from '../../lib/dominio/solicitudes'
import { t } from '../../lib/idioma/idioma'

/** Los conceptos de una cotización con su total. La ven Dirección, Administración y el administrador del cliente. */
export function ConceptosCotizacion({ conceptos, total }: { conceptos: ConceptoCotizacion[]; total: number }) {
  return (
    <ListaFilas aria-label={t('Conceptos de la cotización')}>
      {conceptos.map((c, i) => (
        <FilaLista key={i} titulo={c.descripcion} detalle={cantidadConUnidad(c.cantidad, c.unidad)} valor={enPesos(c.importe)} />
      ))}
      <FilaLista titulo={t('Total')} valor={enPesos(total)} className="border-noche!" />
    </ListaFilas>
  )
}
