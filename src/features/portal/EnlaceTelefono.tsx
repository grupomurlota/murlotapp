import { clasesBoton } from '../../components/estilosBoton'
import { telefonoLegible } from '../../lib/dominio/telefono'
import { t } from '../../lib/idioma/idioma'
import type { ContactoPortal } from './tiposPortal'

/** A dónde llamar y en qué horario. Va guardado con lo demás del portal: también sale sin señal. */
export function EnlaceTelefono({ contacto: { telefono, horario } }: { contacto: ContactoPortal }) {
  return (
    <div className="flex flex-col items-start">
      <a href={`tel:+52${telefono}`} className={clasesBoton({ variante: 'enlace', tamano: 'captura' })}>
        {t('Llamar al {telefono}', { telefono: telefonoLegible(telefono) })}
      </a>
      {horario ? <p className="text-base text-tinta-2 wrap-anywhere">{t('Horario: {horario}', { horario })}</p> : null}
    </div>
  )
}
