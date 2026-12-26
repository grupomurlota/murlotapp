import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { clasesBoton } from '../../components/estilosBoton'
import { t } from '../../lib/idioma/idioma'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { leerReporte } from './borradorReporte'
import { usePortal } from './contextoPortal'

/** En Inicio y en Incidencias: hay un reporte escrito en este celular que no se ha enviado. */
export function ReporteSinEnviar() {
  const { sesion } = useSesion()
  const { organizacion } = usePortal()
  if (!leerReporte(sesion?.user.id ?? '', organizacion.id)) return null
  return (
    <Aviso
      tipo="atencion"
      className="print:hidden"
      titulo={t('Tiene un reporte sin enviar')}
      accion={
        <Link to="/portal/incidencias/nueva" className={clasesBoton({ variante: 'enlace' })}>
          {t('Seguir con el reporte')}
        </Link>
      }
    />
  )
}
