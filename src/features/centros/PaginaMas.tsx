import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { ETIQUETAS_ROL, espaciosPermitidos } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

/** Más: secciones que llegan en los siguientes bloques, tu cuenta y salir. */
export function PaginaMas() {
  const { persona, sesion, roles } = useSesion()
  const puedeIrAMando = espaciosPermitidos(roles).includes('mando')
  return (
    <div className="flex flex-col gap-4">
      <EstadoVacio
        nota="Aquí verás vehículos, acopio, caja chica, incidencias, reporte semanal y ayuda muy pronto"
      />

      <Tarjeta titulo="Tu cuenta">
        <p className="text-base font-semibold">{persona?.nombre ?? sesion?.user.email ?? ''}</p>
        {roles.length > 0 ? (
          <p className="text-base text-tinta-2">{roles.map((r) => ETIQUETAS_ROL[r]).join(' · ')}</p>
        ) : null}
        <div className="mt-4 flex flex-col gap-3">
          {puedeIrAMando ? (
            <EnlaceBoton to="/mando" variante="secundario" ancho>
              <Icono nombre="cambiar" className="size-5" />
              Ir a Mando
            </EnlaceBoton>
          ) : null}
          <EnlaceBoton to="/cambiar-contrasena" state={{ desde: '/centros/mas' }} variante="secundario" ancho>
            <Icono nombre="llave" className="size-5" />
            Cambiar contraseña
          </EnlaceBoton>
          <EnlaceBoton to="/salir" variante="peligro" ancho>
            <Icono nombre="salir" className="size-5" />
            Salir
          </EnlaceBoton>
        </div>
      </Tarjeta>
    </div>
  )
}
