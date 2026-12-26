import type { LinkProps } from 'react-router'
import { FilaLista } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { NOMBRE_CATEGORIA_CASO, NOMBRE_ESTADO_CASO } from '../../lib/dominio/casos'
import { InsigniaEstadoCaso } from '../casos/InsigniaEstadoCaso'
import { duracion, estaAbierto, pasoElObjetivo, type Bandeja, type Caso } from './datosCasos'

interface Props {
  caso: Caso
  bandeja: Bandeja
  a: LinkProps['to']
  /** De quién es: la organización en el Mando, la granja en Centros. */
  titulo: string
  /** Hay una respuesta escrita y sin enviar en este celular. */
  conBorrador?: boolean
}

/** Renglón de un caso para el equipo: de quién es, qué pasa, cuánto lleva y quién lo atiende. */
export function FilaCaso({ caso: c, bandeja, a, titulo, conBorrador = false }: Props) {
  const nombre = c.asignada_a ? (bandeja.personas.get(c.asignada_a)?.nombre ?? 'otra persona del equipo') : null
  const abierto = estaAbierto(c)
  return (
    <FilaLista
      a={a}
      titulo={titulo}
      detalle={`${NOMBRE_CATEGORIA_CASO[c.categoria]}, caso ${c.folio}`}
      masDetalle={
        <>
          <span className="block">
            {abierto ? `Lleva ${duracion(c.creado_en)}. ` : null}
            {nombre ? `Lo atiende: ${nombre}` : abierto ? 'Nadie lo tiene asignado' : null}
          </span>
          <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
            {c.urgencia === 'urgente' && abierto ? <Insignia estado="alerta" texto="Urgente" /> : null}
            {c.espera_respuesta ? <Insignia estado="aviso" icono="campana" texto="Por contestar" /> : null}
            {pasoElObjetivo(c, bandeja.objetivos) ? <Insignia estado="alerta" icono="pendiente" texto="Pasó el tiempo objetivo" /> : null}
            {conBorrador ? <Insignia estado="pendiente" icono="lapiz" texto="Respuesta sin enviar" /> : null}
            <InsigniaEstadoCaso estado={c.estado} texto={NOMBRE_ESTADO_CASO[c.estado]} />
          </span>
        </>
      }
    />
  )
}
