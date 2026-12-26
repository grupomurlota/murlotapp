import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { EspacioIdioma } from '../../lib/idioma/EspacioIdioma'
import { t } from '../../lib/idioma/idioma'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { MarcoAcceso } from '../acceso/MarcoAcceso'
import { reportesSinEnviar } from './borradorReporte'
import { dejarElegida, estaAbierta } from './usePortal'

/** «Salir» para clientes. Al salir se borra lo que el portal guardó en ese celular (`salir` de la sesión), también un reporte sin enviar: antes se dice. */
export function SalirPortal() {
  return (
    <EspacioIdioma>
      <Despedida />
    </EspacioIdioma>
  )
}

function Despedida() {
  const { salir, sesion } = useSesion()
  const navigate = useNavigate()
  const { key } = useLocation()
  const enLinea = useEnLinea()
  const [saliendo, setSaliendo] = useState(false)
  const uid = sesion?.user.id ?? ''
  // Una sola vez: al salir se borran, y la pantalla no debe cambiar antes de irse.
  const [reportes] = useState(() => reportesSinEnviar(uid))
  // Con el portal cerrado no se puede seguir con él: solo quedarse.
  const [conReporte] = useState(() => reportes.find((org) => estaAbierta(uid, org)))
  const mejorQuedarse = !enLinea || reportes.length > 0

  function confirmar() {
    setSaliendo(true)
    salir().catch(() => setSaliendo(false))
  }

  function quedarse() {
    if (conReporte) {
      dejarElegida(uid, conReporte)
      void navigate('/portal/incidencias/nueva')
    }
    // «default»: es la primera pantalla que se abrió, no hay a dónde regresar.
    else if (key === 'default') void navigate('/')
    else void navigate(-1)
  }

  return (
    <MarcoAcceso titulo={t('¿Quiere salir?')}>
      {reportes.length > 0 ? (
        <Aviso tipo="atencion" tamano="captura" titulo={reportes.length === 1 ? t('Tiene un reporte sin enviar') : t('Tiene {n} reportes sin enviar', { n: reportes.length })}>
          {reportes.length === 1 ? t('Si sale, se borra.') : t('Si sale, se borran.')}
        </Aviso>
      ) : null}
      <p className="text-lg leading-snug text-tinta">
        {t('Se borra lo que el portal guardó en este celular. Para volver a entrar necesita su correo y su contraseña.')}
      </p>
      <div role="status">
        {enLinea ? null : (
          <Aviso tipo="atencion" icono="sinSenal">
            {t('No tiene señal. Si sale, no podrá volver a entrar hasta tenerla.')}
          </Aviso>
        )}
      </div>
      <div className="flex flex-col gap-3">
        {/* El amarillo es lo que más conviene: sin señal o con un reporte sin enviar, quedarse. */}
        <Boton variante={mejorQuedarse ? 'secundario' : 'primario'} tamano="captura" ancho onClick={confirmar} ocupado={saliendo} textoOcupado={t('Saliendo…')}>
          {t('Salir')}
        </Boton>
        <Boton
          variante={mejorQuedarse ? 'primario' : 'secundario'}
          tamano="captura"
          ancho
          disabled={saliendo}
          onClick={quedarse}
        >
          {conReporte ? t('Seguir con el reporte') : t('Quedarme')}
        </Boton>
      </div>
    </MarcoAcceso>
  )
}
