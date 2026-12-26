import { Insignia } from '../../../components/Insignia'
import { fechaCorta } from '../../../lib/dominio/fechas'
import { estaCerrada, type Incidencia } from '../../../lib/dominio/incidencias'

/** Lo que hay que notar de un pendiente, con ícono y palabra: urgente, con la fecha vencida o sin enviar. */
export function MarcasPendiente({ pendiente: p, hoy, sinEnviar }: { pendiente: Incidencia; hoy: string; sinEnviar: boolean }) {
  const cerrado = estaCerrada(p.estado)
  const urgente = p.prioridad === 'urgente' && !cerrado
  const vencido = p.para_el !== null && p.para_el < hoy && !cerrado
  if (!urgente && !vencido && !sinEnviar) return null
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
      {urgente ? <Insignia estado="alerta" texto="Urgente" /> : null}
      {vencido ? <Insignia estado="aviso" icono="hoy" texto={`Era para el ${fechaCorta(p.para_el)}`} /> : null}
      {sinEnviar ? <Insignia estado="pendiente" icono="sinSenal" texto="Por enviar" /> : null}
    </span>
  )
}
