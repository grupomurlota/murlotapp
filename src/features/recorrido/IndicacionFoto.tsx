import { useEffect, useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { leerMemoria, marcarVisto, yaVisto } from '../../lib/recorrido/memoria'

const CLAVE = 'indicacion.foto'
const VERSION = 1

interface Props {
  /** `personas.id` de quien captura: cada persona ve la suya. Sin él no se muestra. */
  uid: string | null
  /** Ya hay una foto tomada: la indicación sobra y no vuelve a salir. */
  hayFoto: boolean
}

/** Cómo se toma una foto, la primera vez que una rutina la pide. No guarda nada en la captura. */
export function IndicacionFoto({ uid, hayFoto }: Props) {
  return uid ? <IndicacionDePersona key={uid} uid={uid} hayFoto={hayFoto} /> : null
}

function IndicacionDePersona({ uid, hayFoto }: Props & { uid: string }) {
  const [vista, setVista] = useState(() => yaVisto(leerMemoria(uid), CLAVE, VERSION))

  useEffect(() => {
    if (hayFoto && !vista) marcarVisto(uid, CLAVE, VERSION)
  }, [hayFoto, vista, uid])

  if (vista || hayFoto) return null
  return (
    <Aviso
      tipo="info"
      tamano="captura"
      titulo="La foto se toma aquí mismo"
      anunciar={false}
      onCerrar={() => {
        marcarVisto(uid, CLAVE, VERSION)
        setVista(true)
      }}
    >
      Toca «Tomar foto» y se abre la cámara. Se guarda en tu celular y se envía con la captura, aunque no haya señal.
    </Aviso>
  )
}
