import { useNavigate } from 'react-router'
import { Boton } from '../../components/Boton'
import { Seccion } from '../../components/Seccion'
import { t } from '../../lib/idioma/idioma'
import { InstalarApp } from '../ayuda/InstalarApp'
import { DudasPorPantalla } from '../ayuda/PaginaAyuda'
import { temasPortal } from '../ayuda/temasPortal'
import { ESTADO_REPETIR } from '../recorrido/contexto'
import { recorridoPortal } from '../recorrido/pasos'
import { useContactoPortal, usePortal } from './contextoPortal'
import { EnlaceTelefono } from './EnlaceTelefono'

/** Ayuda del portal (RF-ACC-12, RF-ACC-13): repetir el recorrido, dudas según el tipo de cliente e instalar la app. Abre sin señal. */
export function PaginaAyudaPortal() {
  const { organizacion } = usePortal()
  const contacto = useContactoPortal()
  const navegar = useNavigate()
  return (
    <div className="flex flex-col gap-8">
      <Boton tamano="captura" ancho onClick={() => void navegar(recorridoPortal(organizacion.tipo).ruta, { state: ESTADO_REPETIR })}>
        {t('Repetir recorrido')}
      </Boton>
      {contacto ? (
        <Seccion titulo={t('Hablar con nosotros')}>
          <EnlaceTelefono contacto={contacto} />
        </Seccion>
      ) : null}
      <DudasPorPantalla temas={temasPortal(organizacion.tipo)} />
      <Seccion titulo={t('Instalar la app')}>
        <InstalarApp />
      </Seccion>
    </div>
  )
}
