import { useState } from 'react'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { AvisoPantalla } from '../acceso/AvisoPantalla'
import { MarcoAcceso } from '../acceso/MarcoAcceso'
import { reportesSinEnviar } from './borradorReporte'
import { EnlaceTelefono } from './EnlaceTelefono'
import type { ContactoPortal } from './tiposPortal'

interface Props {
  uid: string
  contacto: ContactoPortal | null
  /** La base no contestó y no hay nada guardado: no se sabe si está abierto. */
  sinRespuesta?: boolean
  revisar: () => Promise<boolean>
}

/** Cerrado para esta persona: puede ser que nunca se haya abierto o que se acabe de cerrar. Los textos valen para los dos. */
export function PantallaPortalCerrado({ uid, contacto, sinRespuesta = false, revisar }: Props) {
  const [revisando, setRevisando] = useState(false)
  const [resultado, setResultado] = useState('')

  async function volverARevisar() {
    setRevisando(true)
    setResultado('')
    // Si ya está abierto, esta pantalla se va sola.
    setResultado((await revisar()) ? 'Por ahora sigue cerrado.' : 'No pudimos revisar. Vea si tiene señal e intente otra vez.')
    setRevisando(false)
  }

  return (
    <MarcoAcceso titulo={sinRespuesta ? 'No pudimos abrir el portal' : 'Por ahora el portal no está abierto para usted'}>
      <AvisoPantalla
        icono={sinRespuesta ? 'sinSenal' : 'pendiente'}
        tono="neutro"
        mensaje={sinRespuesta ? 'Puede ser la señal.' : 'Su cuenta sigue guardada.'}
        detalle={
          sinRespuesta
            ? 'Revise su conexión y vuelva a intentarlo.'
            : `${reportesSinEnviar(uid).length > 0 ? 'También el reporte que no ha enviado, en este celular. ' : ''}Cuando se abra, entre con este mismo correo y contraseña. Si tiene dudas, ${contacto ? 'llámenos' : 'hable con su contacto en Grupo Murlota'}.`
        }
        acciones={
          <>
            <Boton ancho tamano="captura" onClick={() => void volverARevisar()} ocupado={revisando} textoOcupado="Revisando…">
              Revisar otra vez
            </Boton>
            <p role="status" className="text-base leading-snug text-tinta">
              {resultado}
            </p>
            {contacto ? <EnlaceTelefono contacto={contacto} /> : null}
            <EnlaceBoton to="/salir" variante="secundario" tamano="captura" ancho>
              Salir
            </EnlaceBoton>
          </>
        }
      />
    </MarcoAcceso>
  )
}
