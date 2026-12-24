import { useRef, useState } from 'react'
import { Boton } from '../../../components/Boton'
import { Confirmar } from '../../../components/Confirmar'
import { plural } from '../../../components/trenteraConteo'
import { dependientesDe, descartarBorrador, descartarConError } from '../../../lib/offline/cola'
import { esDe, type CapturaLocal } from '../../../lib/offline/db'
import { faltaCrear } from '../../../lib/offline/dependencias'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { esAnulacion } from '../operacion/anulacion'

interface Props {
  captura: CapturaLocal
  /** De qué captura se trata («Bitácora diaria de reproductoras de REP-DOMI-01»): va en la pregunta. */
  nombre: string
  /** Después de descartar (por ejemplo, volver a Pendientes). */
  alDescartar?: () => void
}

/**
 * «Descartar» con confirmación para un borrador o una captura que el servidor rechazó. Borra la
 * captura y sus fotos del celular: no se envía. Las que están en la cola o enviadas no se descartan
 * (no se pierde nada que ya va en camino). Si es la separación que crea una parvada, antes dice cuántas
 * capturas de la parvada nueva se van con ella y cuántas son de otra persona.
 */
export function DescartarCaptura({ captura, nombre, alDescartar }: Props) {
  const { sesion } = useSesion()
  const boton = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [descartando, setDescartando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [seVanConElla, setSeVanConElla] = useState('')
  if (captura.estado !== 'borrador' && captura.estado !== 'error') return null

  const preguntar = async () => {
    if (faltaCrear(captura)) {
      try {
        const seVan = await dependientesDe(captura.id)
        const n = seVan.length
        const ajenas = seVan.filter((c) => !esDe(c, sesion?.user?.id)).length
        const deOtra = ajenas > 0 ? ` (${ajenas} de otra persona)` : ''
        setSeVanConElla(n === 0 ? '' : `También se ${n === 1 ? 'descarta' : 'descartan'} ${plural(n, 'captura', 'capturas')} de la parvada nueva${deOtra}. `)
      } catch {
        setSeVanConElla('También se descarta lo que hayas capturado de la parvada nueva. ')
      }
    }
    setConfirmando(true)
  }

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
      <Boton ref={boton} variante="enlace" tamano="captura" className="self-start" onClick={preguntar}>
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
      error={fallo ? 'No pudimos descartarla. Inténtalo de nuevo.' : null}
      disparador={boton}
      alConfirmar={descartar}
      alCancelar={() => setConfirmando(false)}
    >
      {esAnulacion(captura) ? 'El movimiento se queda como estaba.' : `${seVanConElla}Se borra de tu celular con sus fotos y no se envía. No se puede deshacer.`}
    </Confirmar>
  )
}
