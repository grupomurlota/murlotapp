import { FilaLista } from '../../../components/FilaLista'
import { Seccion } from '../../../components/Seccion'
import { SeccionPlegada } from '../../../components/SeccionPlegada'
import type { VacunaCalendario } from '../../../lib/offline/operacion'
import { urlCaptura } from '../captura/logica'
import { NOMBRE_VIA } from './formato'
import { ListaCorta } from './ListaCorta'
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
      icono={v.estado === 'vencida' ? 'alertas' : v.estado === 'sin_registro' ? 'pendiente' : v.estado === 'hoy' ? 'jeringa' : 'hoy'}
      titulo={v.nombre}
      detalle={unir(conParvada ? v.parvada_codigo : null, semana, via)}
      masDetalle={cuandoToca(v)}
    />
  )
}

/**
 * Dosis que pasaron hace semanas y nadie registró (por ejemplo, las de una parvada que llegó ya grande).
 * No son vencidas: van sin rojo y no suman en los avisos. Las más recientes primero.
 * SUPUESTO: solo se leen, sin «Registrar». R-05 guarda la fecha del día en que se captura, y registrar hoy
 * algo que quizá se aplicó hace semanas dejaría un dato falso.
 * SUPUESTO: solo se muestran a quien registra vacunas (`ROLES_VACUNA`). Los permisos de campo no le dejan
 * leer las aplicaciones, y vería como «sin registro» una que sí se aplicó.
 */
export function VacunasSinRegistro({ vacunas, plegada = false, conParvada = false }: { vacunas: readonly VacunaCalendario[]; plegada?: boolean; conParvada?: boolean }) {
  if (vacunas.length === 0) return null
  const recientes = [...vacunas].sort((a, b) => b.fecha_programada.localeCompare(a.fecha_programada))
  const Marco = plegada ? SeccionPlegada : Seccion
  return (
    <Marco titulo="Sin registro" detalle="Pasó su fecha y no sabemos si se aplicó.">
      <ListaCorta
        nombre="vacunas sin registro"
        filas={recientes.map((v) => (
          <FilaVacuna key={`${v.parvada_id}|${v.plan_id}`} vacuna={v} registra={false} conParvada={conParvada} />
        ))}
      />
    </Marco>
  )
}
