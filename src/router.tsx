import { Navigate, createBrowserRouter, type RouteObject } from 'react-router'
import { PantallaCambiarContrasena } from './features/acceso/PantallaCambiarContrasena'
import { PantallaEntrar } from './features/acceso/PantallaEntrar'
import { PantallaError } from './features/acceso/PantallaError'
import { PantallaSinAcceso } from './features/acceso/PantallaSinAcceso'
import { RequiereRol } from './features/acceso/RequiereRol'
import { RedireccionInicio, RequiereEspacio, RequiereSesion } from './features/acceso/guardas'
import { Salir } from './features/acceso/Salir'
import { PaginaAvisos } from './features/avisos/PaginaAvisos'
import { ProveedorAvisos } from './features/avisos/ProveedorAvisos'
import { PaginaAyuda } from './features/ayuda/PaginaAyuda'
import { PantallaInstalar } from './features/ayuda/PantallaInstalar'
import { LayoutCentros } from './features/centros/LayoutCentros'
import { PaginaCapturar } from './features/centros/PaginaCapturar'
import { PaginaCapturaGuardada, PaginaCapturaNueva, PaginaCapturaTarea } from './features/centros/PaginaCaptura'
import { PaginaClientesCentro } from './features/centros/PaginaClientesCentro'
import { PaginaConflictos } from './features/centros/PaginaConflictos'
import { PaginaDetalleParvada } from './features/centros/PaginaDetalleParvada'
import { PaginaDiasAnteriores } from './features/centros/PaginaDiasAnteriores'
import { PaginaFirmarInforme } from './features/centros/PaginaFirmarInforme'
import { PaginaHoy } from './features/centros/PaginaHoy'
import { PaginaInforme } from './features/centros/PaginaInforme'
import { PaginaInventario } from './features/centros/PaginaInventario'
import { PaginaMas } from './features/centros/PaginaMas'
import { PaginaParvadas } from './features/centros/PaginaParvadas'
import { PaginaPendientes } from './features/centros/PaginaPendientes'
import { PaginaVisitas } from './features/centros/PaginaVisitas'
import { FormularioVisita } from './features/centros/FormularioVisita'
import { FormularioPendiente } from './features/centros/pendientes/FormularioPendiente'
import { PaginaDetallePendiente } from './features/centros/pendientes/PaginaDetallePendiente'
import { PaginaPendientesCentro } from './features/centros/pendientes/PaginaPendientesCentro'
import { ROLES_CASOS_CENTRO, ROLES_CREAN_PENDIENTES, ROLES_DATOS_POR_REVISAR, ROLES_INVENTARIO, ROLES_VEN_INFORME, ROLES_VEN_PENDIENTES, ROLES_VISITAS } from './features/centros/permisosCentros'
import { PaginaCajaChica } from './features/centros/operacion/PaginaCajaChica'
import { PaginaConteo } from './features/centros/operacion/PaginaConteo'
import { PaginaFormularioParvada } from './features/centros/operacion/PaginaFormularioParvada'
import { PaginaIncubacion } from './features/centros/operacion/PaginaIncubacion'
import { PaginaAcopio, PaginaEntregas, PaginaVehiculos } from './features/centros/operacion/PaginasLogistica'
import { PaginaVacunas } from './features/centros/operacion/PaginaVacunas'
import { EntregasCentro } from './features/clientes/EntregasCentro'
import { PaginaClientes } from './features/clientes/PaginaClientes'
import { LayoutMando } from './features/mando/LayoutMando'
import { PaginaAbasto } from './features/mando/PaginaAbasto'
import { PaginaAdministracion } from './features/mando/PaginaAdministracion'
import { PaginaAlertas } from './features/mando/PaginaAlertas'
import { PaginaIndicadores } from './features/mando/PaginaIndicadores'
import { PaginaPendientesRed } from './features/mando/PaginaPendientesRed'
import { PaginaRed } from './features/mando/PaginaRed'
import { PaginaReportes } from './features/mando/PaginaReportes'
import { DetalleIncidencia } from './features/portal/DetalleIncidencia'
import { DetalleSolicitud } from './features/portal/DetalleSolicitud'
import { LayoutPortal } from './features/portal/LayoutPortal'
import { NuevaIncidencia } from './features/portal/NuevaIncidencia'
import { NuevaSolicitud } from './features/portal/NuevaSolicitud'
import { PaginaAyudaPortal } from './features/portal/PaginaAyudaPortal'
import { PaginaBiblioteca } from './features/portal/PaginaBiblioteca'
import { PaginaCuenta } from './features/portal/PaginaCuenta'
import { PaginaIncidencias } from './features/portal/PaginaIncidencias'
import { PaginaInicioPortal } from './features/portal/PaginaInicioPortal'
import { PaginaSolicitudes } from './features/portal/PaginaSolicitudes'
import { RequierePortal } from './features/portal/RequierePortal'
import { m } from './lib/idioma/idioma'
import { ROLES_ABASTO, ROLES_ADMINISTRACION, ROLES_PENDIENTES_RED, ROLES_REPORTES } from './lib/supabase/roles'
import type { ManejoRuta } from './lib/useTituloRuta'
import { Raiz } from './Raiz'

const titulo = (t: string, extra: Omit<ManejoRuta, 'titulo'> = {}): ManejoRuta => ({ titulo: t, ...extra })

// A dónde regresa la flecha si no se sabe de dónde se llegó (useRegreso).
const A_MAS = { volver: { a: '/centros/mas', nombre: 'Más' } }
const A_PENDIENTES = { volver: { a: '/centros/pendientes-centro', nombre: 'Pendientes del centro' } }
const A_PARVADAS = { volver: { a: '/centros/parvadas', nombre: 'Parvadas' } }
const A_PARVADA = { volver: { a: '/centros/parvadas/:id', nombre: 'Parvada' } }
const A_INCIDENCIAS = { volver: { a: '/portal/incidencias', nombre: m('Incidencias') } }
const A_SOLICITUDES = { volver: { a: '/portal/solicitudes', nombre: m('Solicitudes') } }

/** Rutas de la app (modo data router). Las pruebas las montan con createMemoryRouter. */
export const rutas: RouteObject[] = [
  {
    element: <Raiz />,
    errorElement: <PantallaError />,
    children: [
      { path: '/entrar', element: <PantallaEntrar /> },
      { path: '/instalar', element: <PantallaInstalar /> },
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
                <ProveedorAvisos espacio="centros">
                  <LayoutCentros />
                </ProveedorAvisos>
              </RequiereEspacio>
            ),
            children: [
              { index: true, element: <Navigate to="hoy" replace /> },
              { path: 'hoy', element: <PaginaHoy />, handle: titulo('Hoy', { tituloPropio: true }) },
              { path: 'avisos', element: <PaginaAvisos espacio="centros" />, handle: titulo('Avisos', { volver: { a: '/centros/hoy', nombre: 'Hoy' } }) },
              { path: 'dias-anteriores', element: <PaginaDiasAnteriores />, handle: titulo('Días anteriores', { volver: { a: '/centros/hoy', nombre: 'Hoy' } }) },
              { path: 'capturar', element: <PaginaCapturar />, handle: titulo('Capturar') },
              { path: 'capturar/nueva/:codigo', element: <PaginaCapturaNueva />, handle: titulo('Capturar', { volver: { a: '/centros/capturar', nombre: 'Capturar' }, sinBarra: true }) },
              { path: 'capturar/:tareaId', element: <PaginaCapturaTarea />, handle: titulo('Capturar', { volver: { a: '/centros/hoy', nombre: 'Hoy' }, sinBarra: true }) },
              { path: 'capturas/:capturaId', element: <PaginaCapturaGuardada />, handle: titulo('Capturar', { volver: { a: '/centros/pendientes', nombre: 'Por enviar' }, sinBarra: true }) },
              { path: 'parvadas', element: <PaginaParvadas />, handle: titulo('Parvadas') },
              { path: 'parvadas/nueva', element: <PaginaFormularioParvada />, handle: titulo('Nueva parvada', A_PARVADAS) },
              { path: 'parvadas/:id', element: <PaginaDetalleParvada />, handle: titulo('Parvada', A_PARVADAS) },
              { path: 'parvadas/:id/editar', element: <PaginaFormularioParvada />, handle: titulo('Editar parvada', A_PARVADA) },
              { path: 'vacunas', element: <PaginaVacunas />, handle: titulo('Vacunas', A_MAS) },
              { path: 'incubacion', element: <PaginaIncubacion />, handle: titulo('Incubación', A_MAS) },
              { path: 'vehiculos', element: <PaginaVehiculos />, handle: titulo('Vehículos', A_MAS) },
              { path: 'entregas', element: <PaginaEntregas />, handle: titulo('Entregas', A_MAS) },
              { path: 'acopio', element: <PaginaAcopio />, handle: titulo('Acopio', A_MAS) },
              { path: 'caja', element: <PaginaCajaChica />, handle: titulo('Caja chica', A_MAS) },
              { path: 'inventario', element: <PaginaInventario />, handle: titulo('Inventario') },
              {
                path: 'inventario/conteo',
                element: (
                  <RequiereRol roles={ROLES_INVENTARIO} otraRuta="/centros/inventario">
                    <PaginaConteo />
                  </RequiereRol>
                ),
                handle: titulo('Conteo de la bodega', { volver: { a: '/centros/inventario', nombre: 'Inventario' }, sinBarra: true }),
              },
              {
                path: 'informe/:corte?',
                element: (
                  <RequiereRol roles={ROLES_VEN_INFORME} otraRuta="/centros/mas">
                    <PaginaInforme />
                  </RequiereRol>
                ),
                handle: titulo('Informe semanal', A_MAS),
              },
              {
                path: 'informe/:corte/firmar',
                element: (
                  <RequiereRol roles={ROLES_VEN_INFORME} otraRuta="/centros/mas">
                    <PaginaFirmarInforme />
                  </RequiereRol>
                ),
                handle: titulo('Firmar el informe', { volver: { a: '/centros/informe/:corte', nombre: 'Informe semanal' }, sinBarra: true }),
              },
              { path: 'mas', element: <PaginaMas />, handle: titulo('Más') },
              { path: 'pendientes', element: <PaginaPendientes />, handle: titulo('Por enviar', A_MAS) },
              {
                path: 'pendientes-centro',
                element: (
                  <RequiereRol roles={ROLES_VEN_PENDIENTES} otraRuta="/centros/mas">
                    <PaginaPendientesCentro />
                  </RequiereRol>
                ),
                handle: titulo('Pendientes del centro', A_MAS),
              },
              {
                path: 'pendientes-centro/nuevo',
                element: (
                  <RequiereRol roles={ROLES_CREAN_PENDIENTES} otraRuta="/centros/pendientes-centro">
                    <FormularioPendiente />
                  </RequiereRol>
                ),
                handle: titulo('Agregar pendiente', { ...A_PENDIENTES, sinBarra: true }),
              },
              {
                path: 'pendientes-centro/:id',
                element: (
                  <RequiereRol roles={ROLES_VEN_PENDIENTES} otraRuta="/centros/mas">
                    <PaginaDetallePendiente />
                  </RequiereRol>
                ),
                handle: titulo('Pendiente', A_PENDIENTES),
              },
              {
                path: 'clientes',
                element: (
                  <RequiereRol roles={ROLES_CASOS_CENTRO} otraRuta="/centros/mas">
                    <PaginaClientesCentro />
                  </RequiereRol>
                ),
                handle: titulo('Clientes', A_MAS),
              },
              {
                path: 'clientes/entregas',
                element: (
                  <RequiereRol roles={ROLES_CASOS_CENTRO} otraRuta="/centros/mas">
                    <EntregasCentro />
                  </RequiereRol>
                ),
                handle: titulo('Entregas a clientes', { volver: { a: '/centros/clientes', nombre: 'Clientes' } }),
              },
              {
                path: 'clientes/:id',
                element: (
                  <RequiereRol roles={ROLES_CASOS_CENTRO} otraRuta="/centros/mas">
                    <PaginaClientesCentro />
                  </RequiereRol>
                ),
                handle: titulo('Caso', { volver: { a: '/centros/clientes', nombre: 'Clientes' } }),
              },
              {
                path: 'choques',
                element: (
                  <RequiereRol roles={ROLES_DATOS_POR_REVISAR} otraRuta="/centros/mas">
                    <PaginaConflictos />
                  </RequiereRol>
                ),
                handle: titulo('Datos por revisar', A_MAS),
              },
              {
                path: 'visitas',
                element: (
                  <RequiereRol roles={ROLES_VISITAS} otraRuta="/centros/mas">
                    <PaginaVisitas />
                  </RequiereRol>
                ),
                handle: titulo('Visitas al centro', A_MAS),
              },
              {
                path: 'visitas/nueva',
                element: (
                  <RequiereRol roles={ROLES_VISITAS} otraRuta="/centros/mas">
                    <FormularioVisita />
                  </RequiereRol>
                ),
                handle: titulo('Registrar una visita', { volver: { a: '/centros/visitas', nombre: 'Visitas al centro' }, sinBarra: true }),
              },
              { path: 'ayuda', element: <PaginaAyuda espacio="centros" />, handle: titulo('Ayuda', A_MAS) },
              { path: '*', element: <Navigate to="/centros/hoy" replace /> },
            ],
          },
          {
            path: '/mando',
            element: (
              <RequiereEspacio espacio="mando">
                <ProveedorAvisos espacio="mando">
                  <LayoutMando />
                </ProveedorAvisos>
              </RequiereEspacio>
            ),
            children: [
              { index: true, element: <Navigate to="red" replace /> },
              { path: 'red', element: <PaginaRed />, handle: titulo('Red', { tituloPropio: true }) },
              { path: 'avisos', element: <PaginaAvisos espacio="mando" />, handle: titulo('Avisos') },
              { path: 'indicadores', element: <PaginaIndicadores />, handle: titulo('Indicadores') },
              { path: 'alertas', element: <PaginaAlertas />, handle: titulo('Alertas') },
              {
                path: 'pendientes',
                element: (
                  <RequiereRol roles={ROLES_PENDIENTES_RED} otraRuta="/mando/red">
                    <PaginaPendientesRed />
                  </RequiereRol>
                ),
                handle: titulo('Pendientes'),
              },
              { path: 'clientes', element: <PaginaClientes />, handle: titulo('Clientes') },
              {
                path: 'abasto',
                element: (
                  <RequiereRol roles={ROLES_ABASTO} otraRuta="/mando/red">
                    <PaginaAbasto />
                  </RequiereRol>
                ),
                handle: titulo('Abasto', { tituloPropio: true }),
              },
              {
                path: 'reportes',
                element: (
                  <RequiereRol roles={ROLES_REPORTES} otraRuta="/mando/red">
                    <PaginaReportes />
                  </RequiereRol>
                ),
                handle: titulo('Reportes', { tituloPropio: true }),
              },
              {
                path: 'administracion/:seccion?',
                element: (
                  <RequiereRol roles={ROLES_ADMINISTRACION} otraRuta="/mando/red">
                    <PaginaAdministracion />
                  </RequiereRol>
                ),
                handle: titulo('Administración'),
              },
              { path: 'ayuda', element: <PaginaAyuda espacio="mando" />, handle: titulo('Ayuda') },
              { path: '*', element: <Navigate to="/mando/red" replace /> },
            ],
          },
          {
            path: '/portal',
            element: (
              <RequierePortal>
                <LayoutPortal />
              </RequierePortal>
            ),
            children: [
              { index: true, element: <PaginaInicioPortal />, handle: titulo(m('Inicio'), { tituloPropio: true }) },
              { path: 'avisos', element: <PaginaAvisos espacio="portal" />, handle: titulo(m('Avisos'), { volver: { a: '/portal', nombre: m('Inicio') } }) },
              { path: 'biblioteca', element: <PaginaBiblioteca />, handle: titulo(m('Biblioteca')) },
              { path: 'incidencias', element: <PaginaIncidencias />, handle: titulo(m('Incidencias')) },
              { path: 'incidencias/nueva', element: <NuevaIncidencia />, handle: titulo(m('Reportar un problema'), { ...A_INCIDENCIAS, sinBarra: true }) },
              { path: 'incidencias/:id', element: <DetalleIncidencia />, handle: titulo(m('Caso'), A_INCIDENCIAS) },
              { path: 'solicitudes', element: <PaginaSolicitudes />, handle: titulo(m('Solicitudes')) },
              { path: 'solicitudes/nueva', element: <NuevaSolicitud />, handle: titulo(m('Nueva solicitud'), { ...A_SOLICITUDES, sinBarra: true }) },
              { path: 'solicitudes/:id', element: <DetalleSolicitud />, handle: titulo(m('Solicitud'), A_SOLICITUDES) },
              { path: 'cuenta', element: <PaginaCuenta />, handle: titulo(m('Cuenta'), { volver: { a: '/portal', nombre: m('Inicio') } }) },
              { path: 'ayuda', element: <PaginaAyudaPortal />, handle: titulo(m('Ayuda'), { volver: { a: '/portal', nombre: m('Inicio') } }) },
              { path: '*', element: <Navigate to="/portal" replace /> },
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
