import { FilaLista } from '../../../components/FilaLista'
import type { VacunaCalendario } from '../../../lib/offline/operacion'
import { urlCaptura } from '../captura/logica'
import { NOMBRE_VIA } from './formato'
import { cuandoToca, fechaCorta, unir } from './textos'

interface Props {
  vacuna: VacunaCalendario
  /** La persona puede registrarla: el renglón abre la captura con la parvada y la vacuna ya elegidas. */
  registra: boolean
  /** Dice de qué parvada es (en el calendario de todo el centro). */
  conParvada?: boolean
}

/** Renglón de una vacuna del plan: qué es, de quién, cuándo toca o cuándo se aplicó. */
export function FilaVacuna({ vacuna: v, registra, conParvada = false }: Props) {
  const semana = `semana ${v.semana_edad}`
  if (v.estado === 'aplicada') {
    return <FilaLista icono="palomita" titulo={v.nombre} detalle={unir(conParvada ? v.parvada_codigo : semana, `aplicada el ${fechaCorta(v.fecha_aplicada)}`)} />
  }
  const via = v.via ? (NOMBRE_VIA[v.via] ?? v.via).toLowerCase() : null
  return (
    <FilaLista
      a={registra ? urlCaptura('R-05', { parvada: v.parvada_id, vacuna: v.vacuna, via: v.via }) : undefined}
      textoAccion={registra ? 'Registrar' : undefined}
      tono={v.estado === 'vencida' ? 'error' : 'normal'}
      icono={v.estado === 'vencida' ? 'alertas' : v.estado === 'hoy' ? 'jeringa' : 'hoy'}
      titulo={v.nombre}
      detalle={unir(conParvada ? v.parvada_codigo : null, semana, via)}
      masDetalle={cuandoToca(v)}
    />
  )
}
