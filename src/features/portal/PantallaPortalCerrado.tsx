import { useState } from 'react'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { AvisoPantalla } from '../acceso/AvisoPantalla'
import { MarcoAcceso } from '../acceso/MarcoAcceso'

interface Props {
  /** La base no contestó y no hay nada guardado: no se sabe si está abierto. */
  sinRespuesta?: boolean
  revisar: () => Promise<boolean>
}

export function PantallaPortalCerrado({ sinRespuesta = false, revisar }: Props) {
  const [revisando, setRevisando] = useState(false)
  const [resultado, setResultado] = useState('')

  async function volverARevisar() {
    setRevisando(true)
    setResultado('')
    // Si ya está abierto, esta pantalla se va sola.
    setResultado((await revisar()) ? 'Todavía no está abierto.' : 'No pudimos revisar. Vea si tiene señal e intente otra vez.')
    setRevisando(false)
  }

  return (
    <MarcoAcceso titulo={sinRespuesta ? 'No pudimos abrir el portal' : 'El portal todavía no está abierto para usted'}>
      <AvisoPantalla
        icono={sinRespuesta ? 'sinSenal' : 'pendiente'}
        tono="neutro"
        mensaje={sinRespuesta ? 'Puede ser la señal.' : 'Su cuenta ya está lista.'}
        detalle={
          sinRespuesta
            ? 'Revise su conexión y vuelva a intentarlo.'
            : 'Cuando se abra, entre con este mismo correo y contraseña. Si tiene dudas, hable con su contacto en Grupo Murlota.'
        }
        acciones={
          <>
            <Boton ancho tamano="captura" onClick={() => void volverARevisar()} ocupado={revisando} textoOcupado="Revisando…">
              Revisar otra vez
            </Boton>
            <p role="status" className="text-base leading-snug text-tinta">
              {resultado}
            </p>
            <EnlaceBoton to="/salir" variante="secundario" tamano="captura" ancho>
              Salir
            </EnlaceBoton>
          </>
        }
      />
    </MarcoAcceso>
  )
}
