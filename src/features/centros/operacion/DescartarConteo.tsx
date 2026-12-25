import { useRef, useState } from 'react'
import { Boton } from '../../../components/Boton'
import { Confirmar } from '../../../components/Confirmar'
import { plural } from '../../../components/trenteraConteo'
import { conteoContados, descartarConteo } from '../../../lib/offline/conteos'
import type { ConteoBorrador } from '../../../lib/offline/db'

/** «Descartar» un conteo de la bodega a medias, con confirmación: lo contado se borra del celular y no se envía. */
export function DescartarConteo({ conteo }: { conteo: ConteoBorrador }) {
  const boton = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [descartando, setDescartando] = useState(false)
  const [fallo, setFallo] = useState(false)

  const descartar = async () => {
    if (descartando) return
    setDescartando(true)
    setFallo(false)
    try {
      await descartarConteo(conteo.centroId, conteo.autorId)
    } catch {
      setFallo(true)
      setDescartando(false)
    }
  }

  if (!confirmando) {
    return (
      <Boton ref={boton} variante="enlace" tamano="captura" className="self-start" onClick={() => setConfirmando(true)}>
        {/* El espacio va fuera del texto oculto: adentro se pierde al leerlo. */}
        Descartar <span className="sr-only">el conteo de la bodega</span>
      </Boton>
    )
  }
  const contados = conteoContados(conteo)
  return (
    <Confirmar
      pregunta="¿Descartar el conteo de la bodega?"
      textoConfirmar="Sí, descartar"
      textoCancelar="No, conservarlo"
      tamano="captura"
      ocupado={descartando}
      textoOcupado="Descartando…"
      error={fallo ? 'No pudimos descartarlo. Inténtalo de nuevo.' : null}
      disparador={boton}
      alConfirmar={descartar}
      alCancelar={() => {
        setFallo(false)
        setConfirmando(false)
      }}
    >
      Se borra de tu celular lo que contaste de {plural(contados, 'producto', 'productos')} y no se envía. No se puede deshacer.
    </Confirmar>
  )
}
