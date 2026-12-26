import { FilaLista } from '../../../components/FilaLista'
import { diasAbierta, estaCerrada, nombreEstado, type Incidencia } from '../../../lib/dominio/incidencias'
import { NOMBRE_CATEGORIA, NOMBRE_LE_TOCA, titular } from '../../../lib/dominio/textosIncidencias'
import { MarcasPendiente } from './MarcasPendiente'
import { diasEnPalabras } from './textos'

interface Props {
  pendiente: Incidencia
  hoy: string
  /** Él o uno de sus cambios no ha llegado al servidor. */
  sinEnviar: boolean
}

/** Renglón de la lista de pendientes: abre su detalle. */
export function FilaPendiente({ pendiente: p, hoy, sinEnviar }: Props) {
  return (
    <FilaLista
      a={`/centros/pendientes-centro/${p.id}`}
      titulo={titular(p.texto)}
      detalle={`${NOMBRE_CATEGORIA[p.categoria]}: ${nombreEstado(p.categoria, p.estado)}`}
      masDetalle={
        <>
          {estaCerrada(p.estado) ? null : <span className="block">Le toca a: {NOMBRE_LE_TOCA[p.le_toca_a]}</span>}
          <MarcasPendiente pendiente={p} hoy={hoy} sinEnviar={sinEnviar} />
        </>
      }
      valor={diasEnPalabras(diasAbierta(p.abierta_el, p.cerrada_el, hoy), estaCerrada(p.estado))}
    />
  )
}
