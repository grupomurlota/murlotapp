import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { cantidadConUnidad, type ConceptoCotizacion } from '../../lib/dominio/solicitudes'
import { pesos } from '../centros/operacion/categoriasCaja'

/** Los conceptos de una cotización con su total. La ven Dirección, Administración y el administrador del cliente. */
export function ConceptosCotizacion({ conceptos, total }: { conceptos: ConceptoCotizacion[]; total: number }) {
  return (
    <ListaFilas aria-label="Conceptos de la cotización">
      {conceptos.map((c, i) => (
        <FilaLista key={i} titulo={c.descripcion} detalle={cantidadConUnidad(c.cantidad, c.unidad)} valor={pesos.format(c.importe)} />
      ))}
      <FilaLista titulo="Total" valor={pesos.format(total)} className="border-noche!" />
    </ListaFilas>
  )
}
