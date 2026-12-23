import { useRef, useState } from 'react'
import { Boton } from '../../../components/Boton'
import { Confirmar } from '../../../components/Confirmar'
import { descartarBorrador, descartarConError } from '../../../lib/offline/cola'
import type { CapturaLocal } from '../../../lib/offline/db'

interface Props {
  captura: Pick<CapturaLocal, 'id' | 'estado'>
  /** De qué captura se trata («Bitácora diaria de reproductoras de REP-DOMI-01»): va en la pregunta. */
  nombre: string
  /** Después de descartar (por ejemplo, volver a Pendientes). */
  alDescartar?: () => void
}

/**
 * «Descartar» con confirmación para un borrador o una captura que el servidor rechazó. Borra la
 * captura y sus fotos del celular: no se envía. Las que están en la cola o enviadas no se descartan
 * (no se pierde nada que ya va en camino).
 */
export function DescartarCaptura({ captura, nombre, alDescartar }: Props) {
  const boton = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [descartando, setDescartando] = useState(false)
  const [fallo, setFallo] = useState(false)
  if (captura.estado !== 'borrador' && captura.estado !== 'error') return null

  const descartar = async () => {
    if (descartando) return
    setDescartando(true)
    setFallo(false)
    try {
      if (captura.estado === 'borrador') await descartarBorrador(captura.id)
      else await descartarConError(captura.id)
      alDescartar?.()
    } catch {
      setFallo(true)
      setDescartando(false)
    }
  }

  if (!confirmando) {
    return (
      <Boton ref={boton} variante="enlace" tamano="captura" className="self-start" onClick={() => setConfirmando(true)}>
        Descartar
        <span className="sr-only">{` ${nombre}`}</span>
      </Boton>
    )
  }

  return (
    <Confirmar
      pregunta={`¿Descartar ${nombre}?`}
      textoConfirmar="Sí, descartar"
      textoCancelar="No, conservarla"
      tamano="captura"
      ocupado={descartando}
      textoOcupado="Descartando…"
      error={fallo ? 'No pudimos descartarla. Inténtalo otra vez.' : null}
      disparador={boton}
      alConfirmar={descartar}
      alCancelar={() => setConfirmando(false)}
    >
      Se borra de tu celular con sus fotos y no se envía. No se puede deshacer.
    </Confirmar>
  )
}
