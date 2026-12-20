import { EnlaceBoton } from '../../../components/Boton'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { Icono } from '../../../components/Icono'
import { Insignia } from '../../../components/Insignia'
import { Tarjeta } from '../../../components/Tarjeta'
import { fechaCorta } from '../../../lib/dominio/fechas'
import type { VacunaCalendario } from '../../../lib/offline/operacion'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { urlCaptura } from '../captura/logica'
import { ROLES_VACUNA } from '../permisosCentros'
import { NOMBRE_VIA } from './formato'
import { useOperacionActiva } from './useOperacionActiva'

interface Grupo {
  titulo: string
  vacunas: VacunaCalendario[]
  vacio: string
}

/**
 * Calendario de vacunación del centro (RF-CEN-09): lo vencido primero, luego hoy y esta semana y lo
 * que sigue en el mes. «Registrar» abre la captura de R-05 con la parvada y la vacuna ya elegidas.
 */
export function PaginaVacunas() {
  const { catalogo, aviso, operacion, hoy } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  const registra = tieneAlgunRol(roles, ROLES_VACUNA)
  const calendario = operacion?.calendario ?? []

  if (operacion?.sincronizadoEn === null && calendario.length === 0) {
    return <EstadoVacio nota="Necesitas señal la primera vez" detalle="Abre esta pantalla con señal para guardar el calendario en tu celular." />
  }

  const limite = (() => {
    const [a, m, d] = hoy.split('-').map(Number)
    return new Date(Date.UTC(a ?? 2026, (m ?? 1) - 1, (d ?? 1) + 30)).toISOString().slice(0, 10)
  })()
  const grupos: Grupo[] = [
    { titulo: 'Vencidas', vacunas: calendario.filter((v) => v.estado === 'vencida'), vacio: 'No hay vacunas vencidas.' },
    {
      titulo: 'Hoy y esta semana',
      vacunas: calendario.filter((v) => v.estado === 'hoy' || v.estado === 'proxima'),
      vacio: 'Esta semana no toca ninguna vacuna.',
    },
    {
      titulo: 'En las próximas semanas',
      vacunas: calendario.filter((v) => v.estado === 'futura' && v.fecha_programada <= limite),
      vacio: 'No hay vacunas en el próximo mes.',
    },
  ]
  const aplicadas = calendario
    .filter((v) => v.estado === 'aplicada')
    .sort((a, b) => (b.fecha_aplicada ?? '').localeCompare(a.fecha_aplicada ?? ''))
    .slice(0, 10)

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base text-tinta-2">Plan de vacunación provisional, por definir con el MVZ.</p>
      {grupos.map((g) => (
        <Tarjeta key={g.titulo} titulo={g.titulo}>
          {g.vacunas.length === 0 ? (
            <p className="text-base text-tinta-2">{g.vacio}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-costal">
              {g.vacunas.map((v) => (
                <FilaVacuna key={`${v.parvada_id}|${v.plan_id}`} vacuna={v} registra={registra} />
              ))}
            </ul>
          )}
        </Tarjeta>
      ))}
      <Tarjeta titulo="Últimas aplicadas">
        {aplicadas.length === 0 ? (
          <p className="text-base text-tinta-2">Aún no hay vacunas registradas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {aplicadas.map((v) => (
              <li key={`${v.parvada_id}|${v.plan_id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-base">
                <span>
                  <span className="font-semibold">{v.nombre}</span> · {v.parvada_codigo}
                </span>
                <Insignia estado="completo" texto={`Aplicada ${fechaCorta(v.fecha_aplicada)}`} />
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  )
}

function FilaVacuna({ vacuna: v, registra }: { vacuna: VacunaCalendario; registra: boolean }) {
  const insignia =
    v.estado === 'vencida' ? (
      <Insignia estado="alerta" texto={`Vencida · ${fechaCorta(v.fecha_programada)}`} />
    ) : v.estado === 'hoy' ? (
      <Insignia estado="pendiente" texto="Hoy" />
    ) : (
      <Insignia estado="pendiente" texto={fechaCorta(v.fecha_programada)} />
    )
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-titulo text-lg font-semibold">{v.nombre}</p>
          <p className="text-base text-tinta-2">
            {v.parvada_codigo} · semana {v.semana_edad}
            {v.via ? ` · ${NOMBRE_VIA[v.via] ?? v.via}` : ''}
          </p>
        </div>
        {insignia}
      </div>
      {registra ? (
        <EnlaceBoton to={urlCaptura('R-05', { parvada: v.parvada_id, vacuna: v.vacuna, via: v.via })} variante="secundario" tamano="captura" ancho>
          <Icono nombre="capturar" className="size-5" />
          Registrar {v.nombre}
        </EnlaceBoton>
      ) : null}
    </li>
  )
}
