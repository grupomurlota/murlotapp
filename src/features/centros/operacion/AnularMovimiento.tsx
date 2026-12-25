import { useEffect, useId, useRef, useState } from 'react'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { CampoTexto } from '../../../components/CampoTexto'
import { Confirmar } from '../../../components/Confirmar'
import { Insignia } from '../../../components/Insignia'
import type { MovimientoParvada } from '../../../lib/offline/operacion'
import { fechaCorta } from './textos'
import { encolarAnulacion, sePuedeEnviarAnulacion } from './anulacion'

interface Props {
  movimiento: MovimientoParvada
  /** «Descarte»: con su fecha, va en la pregunta. */
  nombre: string
  centroId: string
  autorId: string | null
  /** El servidor rechazó la anulación: se atiende en Por enviar. */
  conError: boolean
  /** Es una separación y la parvada nueva ya tiene capturas: la base no la dejaría sin su parvada. */
  nuevaConCapturas: boolean
  /** La parvada nueva ya se cerró: no hay nada que juntar. */
  nuevaCerrada: boolean
}

/** Movimientos que llevan «la»: la separación, la salida… */
const FEMENINOS: readonly (string | null)[] = ['separar', 'juntar', 'entrada', 'salida', 'salida_cliente', 'salida_centro']

function consecuencia(m: MovimientoParvada): string {
  switch (m.tipo) {
    case 'juntar':
      return 'Las aves regresan a esta parvada. Si la otra parvada ya se contó después, su número no cambia.'
    case 'separar':
      return 'La parvada nueva se quita y sus aves regresan a esta.'
    case 'cierre':
      return 'La parvada vuelve a estar activa.'
    case 'traslado':
      return 'La parvada regresa al corral donde estaba.'
    default:
      return 'Deja de contar en las aves de la parvada.'
  }
}

/** «Anular» un movimiento ya enviado, con su motivo y una confirmación. Corregirlo es anular y registrar de nuevo. */
export function AnularMovimiento({ movimiento: m, nombre, centroId, autorId, conError, nuevaConCapturas, nuevaCerrada }: Props) {
  const id = useId()
  const femenino = FEMENINOS.includes(m.tipo)
  const cual = `${femenino ? 'la' : 'el'} ${nombre.charAt(0).toLowerCase()}${nombre.slice(1)} del ${fechaCorta(m.fecha)}`
  const boton = useRef<HTMLButtonElement>(null)
  const listo = useRef<HTMLParagraphElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [falta, setFalta] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [hecho, setHecho] = useState(false)
  // El botón y la pregunta desaparecen: el foco se queda en este renglón.
  useEffect(() => {
    if (hecho) listo.current?.focus()
  }, [hecho])

  if (conError) {
    return (
      <div className="flex flex-wrap items-center gap-x-4">
        <Insignia estado="alerta" icono="error" texto="No se pudo anular." />
        <EnlaceBoton to="/centros/pendientes" variante="enlace">
          Ver en Por enviar
        </EnlaceBoton>
      </div>
    )
  }
  if (hecho) {
    return (
      <p ref={listo} tabIndex={-1} className="text-base focus:outline-none">
        {`Quedó ${femenino ? 'anulada' : 'anulado'}.${m.anulado && !m.sinEnviar ? '' : ` Se envía ${femenino ? 'sola' : 'solo'} cuando haya señal.`}`}
      </p>
    )
  }
  if (!sePuedeEnviarAnulacion(m)) return null
  if (nuevaConCapturas && nuevaCerrada) return null
  if (nuevaConCapturas) return <p className="text-base">Ya hay capturas en la parvada nueva. Júntala con la de origen.</p>
  if (!abierto) {
    return (
      <Boton ref={boton} variante="enlace" onClick={() => setAbierto(true)}>
        Anular
        <span className="sr-only">{` ${cual}`}</span>
      </Boton>
    )
  }

  const anular = async () => {
    if (guardando) return
    const texto = motivo.trim()
    if (!texto) {
      setFalta(true)
      document.getElementById(`${id}-motivo`)?.focus()
      return
    }
    setGuardando(true)
    setFallo(false)
    try {
      await encolarAnulacion(m, texto, centroId, autorId)
      setHecho(true)
    } catch {
      setFallo(true)
    }
    setGuardando(false)
  }

  return (
    <Confirmar
      pregunta={`¿Anular ${cual}?`}
      textoConfirmar="Sí, anular"
      textoCancelar="No, dejarlo"
      tamano="captura"
      ocupado={guardando}
      error={fallo ? 'No pudimos guardarlo en tu celular. Inténtalo de nuevo.' : null}
      disparador={boton}
      alConfirmar={() => void anular()}
      alCancelar={() => setAbierto(false)}
    >
      <div className="flex flex-col gap-3">
        <p>{`${consecuencia(m)} Se queda en la lista como ${femenino ? 'anulada' : 'anulado'}.`}</p>
        <CampoTexto
          id={`${id}-motivo`}
          etiqueta="Motivo"
          obligatorio
          autoComplete="off"
          valor={motivo}
          onCambio={setMotivo}
          errores={falta && !motivo.trim() ? ['Escribe el motivo.'] : []}
        />
      </div>
    </Confirmar>
  )
}
