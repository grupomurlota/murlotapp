import { EnlaceBoton } from '../../../components/Boton'
import { FilaLista } from '../../../components/FilaLista'
import { Insignia } from '../../../components/Insignia'
import { Seccion } from '../../../components/Seccion'
import { SeccionPlegada } from '../../../components/SeccionPlegada'
import type { VacunaCalendario } from '../../../lib/offline/operacion'
import { urlCaptura } from '../captura/logica'
import { NOMBRE_VIA } from './formato'
import { ListaCorta } from './ListaCorta'
import { cuandoToca, porFechaQueToca, textoAplicada, textoDecision, unir } from './textos'
import { claveDosis, type DecisionesDeVacunas } from './useDecisionesDeVacunas'

/** Lo que la persona puede hacer con las vacunas y lo que ya decidió en este celular. */
export interface AccionesVacuna {
  /** Puede registrarlas: el renglón abre la captura con la parvada y la vacuna ya elegidas. */
  registra: boolean
  /** Puede aplazarlas o decir que ya se aplicaron. */
  aclara: boolean
  decisiones: DecisionesDeVacunas
}

interface Props {
  vacuna: VacunaCalendario
  acciones: AccionesVacuna
  /** Dice de qué parvada es (en el calendario de todo el centro). */
  conParvada?: boolean
}

/**
 * Renglón de una vacuna del plan: qué es, de quién, cuándo toca o cuándo se aplicó. «Registrar» es todo el renglón;
 * «Aplazar» o «Ya se aplicó» va debajo, aparte, para que no se toque una por otra.
 */
export function FilaVacuna({ vacuna: v, acciones, conParvada = false }: Props) {
  const semana = `semana ${v.semana_edad}`
  const local = acciones.decisiones.get(claveDosis(v))
  // La que aquí se dijo que ya se aplicó sale como aplicada, y mientras no se envíe lo dice.
  if (v.estado === 'aplicada' && !local) {
    return <FilaLista icono="palomita" titulo={v.nombre} detalle={unir(conParvada ? v.parvada_codigo : semana, textoAplicada(v))} />
  }
  const sinRegistro = v.estado === 'sin_registro'
  // R-05 guarda la fecha del día en que se captura: una que quizá se aplicó hace semanas solo se registra si al lado
  // se puede decir «Ya se aplicó». Si eso ya se dijo aquí, tampoco se pide registrarla.
  const registra = acciones.registra && local?.decision !== 'ya_aplicada' && (!sinRegistro || acciones.aclara)
  const aclara = acciones.registra && acciones.aclara && !local && v.estado !== 'futura'
  const via = v.via ? (NOMBRE_VIA[v.via] ?? v.via).toLowerCase() : null
  return (
    <FilaLista
      a={registra ? urlCaptura('R-05', { parvada: v.parvada_id, vacuna: v.vacuna, via: v.via }) : undefined}
      textoAccion={registra ? 'Registrar' : undefined}
      tono={v.estado === 'vencida' ? 'error' : 'normal'}
      icono={v.estado === 'vencida' ? 'alertas' : v.estado === 'aplicada' ? 'palomita' : sinRegistro ? 'pendiente' : v.estado === 'hoy' ? 'jeringa' : 'hoy'}
      titulo={v.nombre}
      detalle={unir(conParvada ? v.parvada_codigo : null, semana, via)}
      masDetalle={local ? <Insignia estado={local.porEnviar ? 'pendiente' : 'enviado'} texto={textoDecision(local)} /> : cuandoToca(v)}
    >
      {aclara ? (
        <EnlaceBoton
          to={urlCaptura('R-27', { parvada: v.parvada_id, vacuna: v.vacuna, semana_plan: String(v.semana_edad), decision: sinRegistro ? 'ya_aplicada' : 'aplazada' })}
          variante="enlace"
        >
          {sinRegistro ? 'Ya se aplicó' : 'Aplazar'} <span className="sr-only">{`${v.nombre}, ${semana}${conParvada ? `, ${v.parvada_codigo}` : ''}`}</span>
        </EnlaceBoton>
      ) : null}
    </FilaLista>
  )
}

interface PropsSinRegistro {
  vacunas: readonly VacunaCalendario[]
  acciones: AccionesVacuna
  plegada?: boolean
  conParvada?: boolean
}

/**
 * Dosis que pasaron hace semanas y nadie registró (por ejemplo, las de una parvada que llegó ya grande).
 * No son vencidas: van sin rojo y no suman en los avisos. Las más recientes primero.
 */
export function VacunasSinRegistro({ vacunas, acciones, plegada = false, conParvada = false }: PropsSinRegistro) {
  if (vacunas.length === 0) return null
  const recientes = [...vacunas].sort((a, b) => porFechaQueToca(b, a))
  const Marco = plegada ? SeccionPlegada : Seccion
  return (
    <Marco titulo="Sin registro" detalle="Pasó su fecha y no sabemos si se aplicó.">
      <ListaCorta
        nombre="vacunas sin registro"
        filas={recientes.map((v) => (
          <FilaVacuna key={`${v.parvada_id}|${v.plan_id}`} vacuna={v} acciones={acciones} conParvada={conParvada} />
        ))}
      />
    </Marco>
  )
}
