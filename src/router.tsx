import { Navigate, createBrowserRouter, type RouteObject } from 'react-router'
import { PantallaCambiarContrasena } from './features/acceso/PantallaCambiarContrasena'
import { PantallaEntrar } from './features/acceso/PantallaEntrar'
import { PantallaError } from './features/acceso/PantallaError'
import { PantallaSinAcceso } from './features/acceso/PantallaSinAcceso'
import { RequiereRol } from './features/acceso/RequiereRol'
import { RedireccionInicio, RequiereEspacio, RequiereSesion } from './features/acceso/guardas'
import { Salir } from './features/acceso/Salir'
import { LayoutCentros } from './features/centros/LayoutCentros'
import { PaginaCapturar } from './features/centros/PaginaCapturar'
import { PaginaCapturaGuardada, PaginaCapturaNueva, PaginaCapturaTarea } from './features/centros/PaginaCaptura'
import { PaginaConflictos } from './features/centros/PaginaConflictos'
import { PaginaDetalleParvada } from './features/centros/PaginaDetalleParvada'
import { PaginaHoy } from './features/centros/PaginaHoy'
import { PaginaInventario } from './features/centros/PaginaInventario'
import { PaginaMas } from './features/centros/PaginaMas'
import { PaginaParvadas } from './features/centros/PaginaParvadas'
import { PaginaPendientes } from './features/centros/PaginaPendientes'
import { ROLES_CONFLICTOS } from './features/centros/permisosCentros'
import { PaginaCajaChica } from './features/centros/operacion/PaginaCajaChica'
import { PaginaFormularioParvada } from './features/centros/operacion/PaginaFormularioParvada'
import { PaginaIncubacion } from './features/centros/operacion/PaginaIncubacion'
import { PaginaAcopio, PaginaEntregas, PaginaVehiculos } from './features/centros/operacion/PaginasLogistica'
import { PaginaVacunas } from './features/centros/operacion/PaginaVacunas'
import { LayoutMando } from './features/mando/LayoutMando'
import { PaginaAbasto } from './features/mando/PaginaAbasto'
import { PaginaAdministracion } from './features/mando/PaginaAdministracion'
import { PaginaAlertas } from './features/mando/PaginaAlertas'
import { PaginaIndicadores } from './features/mando/PaginaIndicadores'
import { PaginaRed } from './features/mando/PaginaRed'
import { PaginaReportes } from './features/mando/PaginaReportes'
import { ROLES_ADMINISTRACION } from './lib/supabase/roles'
import type { ManejoRuta } from './lib/useTituloRuta'

const titulo = (t: string): ManejoRuta => ({ titulo: t })

/** Rutas de la app (modo data router). Las pruebas las montan con createMemoryRouter. */
export const rutas: RouteObject[] = [
  {
    errorElement: <PantallaError />,
    children: [
      { path: '/entrar', element: <PantallaEntrar /> },
      {
        element: <RequiereSesion />,
        children: [
          { index: true, element: <RedireccionInicio /> },
          { path: '/cambiar-contrasena', element: <PantallaCambiarContrasena /> },
          { path: '/salir', element: <Salir /> },
          { path: '/sin-acceso', element: <PantallaSinAcceso /> },
          {
            path: '/centros',
            element: (
              <RequiereEspacio espacio="centros">
                <LayoutCentros />
              </RequiereEspacio>
            ),
            children: [
              { index: true, element: <Navigate to="hoy" replace /> },
              { path: 'hoy', element: <PaginaHoy />, handle: titulo('Hoy') },
              { path: 'capturar', element: <PaginaCapturar />, handle: titulo('Capturar') },
              { path: 'capturar/nueva/:codigo', element: <PaginaCapturaNueva />, handle: titulo('Capturar') },
              { path: 'capturar/:tareaId', element: <PaginaCapturaTarea />, handle: titulo('Capturar') },
              { path: 'capturas/:capturaId', element: <PaginaCapturaGuardada />, handle: titulo('Capturar') },
              { path: 'parvadas', element: <PaginaParvadas />, handle: titulo('Parvadas') },
              { path: 'parvadas/nueva', element: <PaginaFormularioParvada />, handle: titulo('Nueva parvada') },
              { path: 'parvadas/:id', element: <PaginaDetalleParvada />, handle: titulo('Parvada') },
              { path: 'parvadas/:id/editar', element: <PaginaFormularioParvada />, handle: titulo('Editar parvada') },
              { path: 'vacunas', element: <PaginaVacunas />, handle: titulo('Vacunas') },
              { path: 'incubacion', element: <PaginaIncubacion />, handle: titulo('Incubación') },
              { path: 'vehiculos', element: <PaginaVehiculos />, handle: titulo('Vehículos') },
              { path: 'entregas', element: <PaginaEntregas />, handle: titulo('Entregas') },
              { path: 'acopio', element: <PaginaAcopio />, handle: titulo('Acopio') },
              { path: 'caja', element: <PaginaCajaChica />, handle: titulo('Caja chica') },
              { path: 'inventario', element: <PaginaInventario />, handle: titulo('Inventario') },
              { path: 'mas', element: <PaginaMas />, handle: titulo('Más') },
              { path: 'pendientes', element: <PaginaPendientes />, handle: titulo('Por enviar') },
              {
                path: 'choques',
                element: (
                  <RequiereRol roles={ROLES_CONFLICTOS} otraRuta="/centros/mas">
                    <PaginaConflictos />
                  </RequiereRol>
                ),
                handle: titulo('Choques de datos'),
              },
              { path: '*', element: <Navigate to="/centros/hoy" replace /> },
            ],
          },
          {
            path: '/mando',
            element: (
              <RequiereEspacio espacio="mando">
                <LayoutMando />
              </RequiereEspacio>
            ),
            children: [
              { index: true, element: <Navigate to="red" replace /> },
              { path: 'red', element: <PaginaRed />, handle: titulo('Red') },
              { path: 'indicadores', element: <PaginaIndicadores />, handle: titulo('Indicadores') },
              { path: 'alertas', element: <PaginaAlertas />, handle: titulo('Alertas') },
              { path: 'abasto', element: <PaginaAbasto />, handle: titulo('Abasto') },
              { path: 'reportes', element: <PaginaReportes />, handle: titulo('Reportes') },
              {
                path: 'administracion/:seccion?',
                element: (
                  <RequiereRol roles={ROLES_ADMINISTRACION} otraRuta="/mando/red">
                    <PaginaAdministracion />
                  </RequiereRol>
                ),
                handle: titulo('Administración'),
              },
              { path: '*', element: <Navigate to="/mando/red" replace /> },
            ],
          },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]

export function crearRouter() {
  return createBrowserRouter(rutas)
}

export type RouterApp = ReturnType<typeof crearRouter>
