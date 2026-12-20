import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono, type NombreIcono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { useEstadoCola } from '../../lib/offline/useEstadoCola'
import { ETIQUETAS_ROL, espaciosPermitidos, tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { BotonReiniciarDemo } from '../demo/BotonReiniciarDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { ROLES_CAJA, ROLES_CONFLICTOS } from './permisosCentros'
import { useCatalogoActivo } from './useCatalogoActivo'

const ROLES_PRODUCCION: readonly RolApp[] = ['responsable_centro', 'campo', 'mvz', 'direccion', 'compras', 'comercial']
const ROLES_LOGISTICA_VER: readonly RolApp[] = ['responsable_centro', 'logistica', 'direccion', 'comercial', 'administracion']

interface Seccion {
  a: string
  texto: string
  icono: NombreIcono
}

/** Más: secciones que llegan en los siguientes bloques, tu cuenta y salir. */
export function PaginaMas() {
  const { persona, sesion, roles } = useSesion()
  const puedeIrAMando = espaciosPermitidos(roles).includes('mando')
  const modoDemo = useModoDemo()
  const { porEnviar, conError } = useEstadoCola(sesion?.user?.id ?? null)
  const revisaChoques = tieneAlgunRol(roles, ROLES_CONFLICTOS)
  const { catalogo } = useCatalogoActivo()
  // Una sección aparece si su rutina aplica a este centro (plantillas_rutina.centros).
  const aplica = (codigo: string) =>
    catalogo?.plantillas.some((p) => p.codigo === codigo && Boolean(catalogo.centro?.codigo) && (p.centros ?? []).includes(catalogo.centro?.codigo ?? '')) ?? false
  const operacion: Seccion[] = [
    ...(tieneAlgunRol(roles, ROLES_PRODUCCION) ? [{ a: '/centros/vacunas', texto: 'Vacunas', icono: 'capturar' as const }] : []),
    ...(tieneAlgunRol(roles, ROLES_PRODUCCION) && aplica('R-04') ? [{ a: '/centros/incubacion', texto: 'Incubación', icono: 'hoy' as const }] : []),
    ...(tieneAlgunRol(roles, ROLES_LOGISTICA_VER) && aplica('R-14') ? [{ a: '/centros/vehiculos', texto: 'Vehículos', icono: 'abasto' as const }] : []),
    ...(tieneAlgunRol(roles, ROLES_LOGISTICA_VER) && aplica('R-15') ? [{ a: '/centros/entregas', texto: 'Entregas', icono: 'enviado' as const }] : []),
    ...(tieneAlgunRol(roles, [...ROLES_LOGISTICA_VER, 'compras']) && aplica('R-16') ? [{ a: '/centros/acopio', texto: 'Acopio', icono: 'inventario' as const }] : []),
    ...(tieneAlgunRol(roles, ROLES_CAJA) ? [{ a: '/centros/caja', texto: 'Caja chica', icono: 'reportes' as const }] : []),
  ]
  return (
    <div className="flex flex-col gap-4">
      {operacion.length > 0 ? (
        <Tarjeta titulo="Operación">
          <div className="flex flex-col gap-3">
            {operacion.map((o) => (
              <EnlaceBoton key={o.a} to={o.a} variante="secundario" tamano="captura" ancho className="justify-start">
                <Icono nombre={o.icono} className="size-6 shrink-0" />
                <span className="flex-1 text-left">{o.texto}</span>
              </EnlaceBoton>
            ))}
          </div>
        </Tarjeta>
      ) : null}
      <Tarjeta titulo="Envíos">
        <div className="flex flex-col gap-3">
          <EnlaceBoton to="/centros/pendientes" variante="secundario" tamano="captura" ancho className="justify-start">
            <Icono nombre="pendiente" className="size-6 shrink-0" />
            <span className="flex-1 text-left">Pendientes por enviar</span>
            <span className="text-base font-normal">
              {porEnviar === 0 ? 'Todo enviado' : conError > 0 ? `${porEnviar} · ${conError} con error` : `${porEnviar}`}
            </span>
          </EnlaceBoton>
          {revisaChoques ? (
            <EnlaceBoton to="/centros/choques" variante="secundario" tamano="captura" ancho className="justify-start">
              <Icono nombre="alertas" className="size-6 shrink-0" />
              <span className="flex-1 text-left">Revisar choques de datos</span>
            </EnlaceBoton>
          ) : null}
        </div>
      </Tarjeta>

      <EstadoVacio nota="Aquí verás incidencias, reporte semanal y ayuda muy pronto" />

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

      {modoDemo ? (
        <Tarjeta titulo="Modo demostración">
          <p className="mb-4 text-base">
            Los datos son inventados y viven solo en este dispositivo. Si los reinicias, vuelven los del inicio.
          </p>
          <BotonReiniciarDemo />
        </Tarjeta>
      ) : null}
    </div>
  )
}
