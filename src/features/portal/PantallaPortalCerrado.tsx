import { useState } from 'react'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { m, t } from '../../lib/idioma/idioma'
import { AvisoPantalla } from '../acceso/AvisoPantalla'
import { MarcoAcceso } from '../acceso/MarcoAcceso'
import { reportesSinEnviar } from './borradorReporte'
import { CambiarIdioma } from './CambiarIdioma'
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
    setResultado((await revisar()) ? m('Por ahora sigue cerrado.') : m('No pudimos revisar. Vea si tiene señal e intente otra vez.'))
    setRevisando(false)
  }

  return (
    <MarcoAcceso titulo={sinRespuesta ? t('No pudimos abrir el portal') : t('Por ahora el portal no está abierto para usted')}>
      <CambiarIdioma />
      <AvisoPantalla
        icono={sinRespuesta ? 'sinSenal' : 'pendiente'}
        tono="neutro"
        mensaje={sinRespuesta ? t('Puede ser la señal.') : t('Su cuenta sigue guardada.')}
        detalle={
          sinRespuesta
            ? t('Revise su conexión y vuelva a intentarlo.')
            : [
                reportesSinEnviar(uid).length > 0 ? t('También el reporte que no ha enviado, en este celular.') : '',
                t('Cuando se abra, entre con este mismo correo y contraseña.'),
                contacto ? t('Si tiene dudas, llámenos.') : t('Si tiene dudas, hable con su contacto en Grupo Murlota.'),
              ]
                .filter(Boolean)
                .join(' ')
        }
        acciones={
          <>
            <Boton ancho tamano="captura" onClick={() => void volverARevisar()} ocupado={revisando} textoOcupado={t('Revisando…')}>
              {t('Revisar otra vez')}
            </Boton>
            <p role="status" className="text-base leading-snug text-tinta">
              {t(resultado)}
            </p>
            {contacto ? <EnlaceTelefono contacto={contacto} /> : null}
            <EnlaceBoton to="/salir" variante="secundario" tamano="captura" ancho>
              {t('Salir')}
            </EnlaceBoton>
          </>
        }
      />
    </MarcoAcceso>
  )
}
