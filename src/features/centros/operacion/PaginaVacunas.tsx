import { EstadoVacio } from '../../../components/EstadoVacio'
import { Insignia } from '../../../components/Insignia'
import { ListaFilas } from '../../../components/FilaLista'
import { Seccion } from '../../../components/Seccion'
import { sumarDiasFecha } from '../../../lib/dominio/fechas'
import type { VacunaCalendario } from '../../../lib/offline/operacion'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { ROLES_VACUNA } from '../permisosCentros'
import { puedeAclararVacunas } from '../rutinasCentro'
import { ListaCorta } from './ListaCorta'
import { fechaQueToca, porFechaQueToca } from './textos'
import { seMuestra, useDecisionesDeVacunas } from './useDecisionesDeVacunas'
import { useOperacionActiva } from './useOperacionActiva'
import { FilaVacuna, VacunasSinRegistro, type AccionesVacuna } from './VacunasFilas'

/**
 * Calendario de vacunación del centro (RF-CEN-09): lo vencido primero, luego hoy y esta semana y lo
 * que sigue en el mes, y al final lo que pasó sin registro. «Registrar» abre la captura de
 * R-05 con la parvada y la vacuna ya elegidas; «Aplazar» y «Ya se aplicó», la de R-27.
 */
export function PaginaVacunas() {
  const { catalogo, centro, aviso, avisoOperacion, operacion, hoy } = useOperacionActiva()
  const decisiones = useDecisionesDeVacunas(operacion?.sincronizadoEn)
  const { roles } = useSesion()
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  const registra = tieneAlgunRol(roles, ROLES_VACUNA)
  const acciones: AccionesVacuna = { registra, aclara: puedeAclararVacunas(catalogo, centro), decisiones }
  const calendario = (operacion?.calendario ?? []).filter((v) => seMuestra(v, registra)).sort(porFechaQueToca)
  if (avisoOperacion && calendario.length === 0) return <>{avisoOperacion}</>
  if (calendario.length === 0) {
    return <EstadoVacio vacia nota="Aún no hay vacunas" detalle="Aparecen cuando una parvada activa tiene vacunas en el plan." />
  }

  const limite = sumarDiasFecha(hoy, 30)
  const vencidas = calendario.filter((v) => v.estado === 'vencida')
  const semana = calendario.filter((v) => v.estado === 'hoy' || v.estado === 'proxima')
  const futuras = calendario.filter((v) => v.estado === 'futura' && fechaQueToca(v) <= limite)
  const aplicadas = calendario
    .filter((v) => v.estado === 'aplicada')
    .sort((a, b) => (b.fecha_aplicada ?? '').localeCompare(a.fecha_aplicada ?? ''))
    .slice(0, 10)
  const filas = (vacunas: VacunaCalendario[]) => vacunas.map((v) => <FilaVacuna key={`${v.parvada_id}|${v.plan_id}`} vacuna={v} acciones={acciones} conParvada />)

  return (
    <div className="flex flex-col gap-8">
      {vencidas.length > 0 ? (
        <Seccion titulo={vencidas.length === 1 ? '1 vacuna vencida' : `${vencidas.length} vacunas vencidas`}>
          <ListaFilas>{filas(vencidas)}</ListaFilas>
        </Seccion>
      ) : (
        <p>
          <Insignia estado="completo" texto="No hay vacunas vencidas" />
        </p>
      )}
      <Seccion titulo="Hoy y esta semana">
        {semana.length > 0 ? <ListaFilas>{filas(semana)}</ListaFilas> : <p className="text-base text-tinta-2">Esta semana no toca ninguna vacuna.</p>}
      </Seccion>
      {futuras.length > 0 ? (
        <Seccion titulo="En las próximas semanas">
          <ListaFilas>{filas(futuras)}</ListaFilas>
        </Seccion>
      ) : null}
      <VacunasSinRegistro vacunas={calendario.filter((v) => v.estado === 'sin_registro')} acciones={acciones} conParvada />
      {aplicadas.length > 0 ? (
        <Seccion titulo="Últimas aplicadas">
          <ListaCorta nombre="vacunas aplicadas" filas={filas(aplicadas)} />
        </Seccion>
      ) : null}
      <p className="text-base text-tinta-2">El plan de vacunación es provisional, por definir con el MVZ.</p>
    </div>
  )
}
