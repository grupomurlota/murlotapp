import { FilaLista } from './FilaLista'
import { Insignia } from './Insignia'

interface Props {
  codigo: string
  /** Nombre de la línea genética (o nulo si no se registró). */
  linea: string | null
  /** Nombre del área actual (o nulo si no tiene). */
  area: string | null
  /** Etapa en palabras ("Crecimiento"). */
  etapa: string
  /** Edad en palabras ("12 semanas y 3 días"). */
  edad: string
  hembras: number
  machos: number
  /** Aves actuales (iniciales − mortalidad − salidas), si ya se calcularon. */
  hembrasActuales?: number | null
  machosActuales?: number | null
  /** El celular no sabe el número exacto hasta enviar lo que tiene. */
  aproximado?: boolean
  /** Lo que hay que atender («Vacuna vencida»): va en rojo con ícono. */
  alerta?: string | null
  /** Algo que toca, pero no es un problema («Vacuna hoy»): neutro, con ícono. */
  recordatorio?: string | null
  /** Si ya se cerró, cuándo («Cerrada el 12 de mayo de 2026»): va en lugar de su edad y sus aves. */
  cerrada?: string | null
  /** A dónde lleva al tocarla (detalle de la parvada). */
  a: string
}

const numero = new Intl.NumberFormat('es-MX')

/** Renglón de parvada (docs/05 §9): clave, dónde está y su edad, cuántas aves y lo que hay que atender. */
export function TarjetaParvada({ codigo, linea, area, etapa, edad, hembras, machos, hembrasActuales, machosActuales, aproximado, alerta, recordatorio, cerrada, a }: Props) {
  const conActuales = hembrasActuales !== undefined && hembrasActuales !== null
  const h = conActuales ? hembrasActuales : hembras
  const m = conActuales ? (machosActuales ?? machos) : machos
  const aves = [`${numero.format(h)} ${h === 1 ? 'hembra' : 'hembras'}`, m > 0 ? `${numero.format(m)} ${m === 1 ? 'macho' : 'machos'}` : null]
    .filter(Boolean)
    .join(' y ')
  return (
    <FilaLista
      como="div"
      a={a}
      titulo={codigo}
      nivel={3}
      detalle={[linea, area ?? 'Sin área'].filter(Boolean).join(', ')}
      masDetalle={
        <>
          <span className="block">{cerrada ?? `${etapa}, ${edad}`}</span>
          {cerrada ? null : <span className="block">{conActuales ? `${aves}${aproximado ? ', número aproximado' : ''}` : `${aves} al inicio`}</span>}
          {alerta ? (
            <span className="mt-1 block">
              <Insignia estado="alerta" texto={alerta} />
            </span>
          ) : null}
          {recordatorio ? (
            <span className="mt-1 block">
              <Insignia estado="aviso" icono="jeringa" texto={recordatorio} />
            </span>
          ) : null}
        </>
      }
    />
  )
}
