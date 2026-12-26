import { useState } from 'react'
import { CampoEleccion } from '../../components/CampoEleccion'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { t } from '../../lib/idioma/idioma'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useOtras } from './avisosPortal'
import { CambiarIdioma } from './CambiarIdioma'
import { useAvisoAceptado, usePortal } from './contextoPortal'

/** Cuenta del cliente: su organización, contraseña, el aviso que aceptó y salir. Sin botón amarillo. */
export function PaginaCuenta() {
  const { persona, sesion } = useSesion()
  const { organizacion, organizaciones, elegir } = usePortal()
  const aviso = useAvisoAceptado()
  const conAvisos = useOtras()
  const [verAviso, setVerAviso] = useState(false)
  const correo = sesion?.user.email
  return (
    <div className="flex flex-col gap-6">
      <div className="text-lg leading-snug wrap-anywhere">
        <p className="font-bold">{persona?.nombre ?? correo}</p>
        {persona?.nombre && correo ? <p className="text-tinta-2">{correo}</p> : null}
        {organizaciones.length === 1 ? <p className="text-tinta-2">{organizacion.nombre}</p> : null}
      </div>
      <CambiarIdioma />
      {organizaciones.length > 1 ? (
        <CampoEleccion
          id="organizacion"
          etiqueta={t('¿Qué organización quiere ver?')}
          obligatorio
          modo="una"
          opciones={organizaciones.map((o) => ({ valor: o.id, etiqueta: o.nombre, detalle: conAvisos.some((c) => c.id === o.id) ? t('Tiene avisos nuevos') : undefined }))}
          valor={organizacion.id}
          onCambio={(id) => elegir(String(id))}
        />
      ) : null}
      <Seccion titulo={t('Su cuenta')} tituloOculto>
        <ListaFilas>
          <FilaLista sinLinea a="/cambiar-contrasena" estadoEnlace={{ desde: '/portal/cuenta' }} icono="llave" titulo={t('Cambiar contraseña')} />
          {aviso ? (
            <FilaLista
              icono="lista"
              titulo={t('Aviso de privacidad')}
              detalle={t('El que usted aceptó')}
              alTocar={() => setVerAviso(!verAviso)}
              abierta={verAviso}
            >
              <p lang="es-MX" className="text-lg leading-normal wrap-anywhere whitespace-pre-line">{aviso.texto}</p>
            </FilaLista>
          ) : null}
          <FilaLista a="/salir" icono="salir" titulo={t('Salir')} />
        </ListaFilas>
      </Seccion>
    </div>
  )
}
