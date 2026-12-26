import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { estaCerrada } from '../../lib/dominio/incidencias'
import { usePendientesCentro } from '../../lib/offline/pendientesCentro'
import { useEstadoCola } from '../../lib/offline/useEstadoCola'
import { ETIQUETAS_ROL, espaciosPermitidos, tieneAlgunRol, type RolApp } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { BotonReiniciarDemo } from '../demo/BotonReiniciarDemo'
import { useModoDemo } from '../demo/contextoDemo'
import { ROLES_CAJA, ROLES_CASOS_CENTRO, ROLES_DATOS_POR_REVISAR, ROLES_VEN_INFORME, ROLES_VEN_PENDIENTES, ROLES_VISITAS } from './permisosCentros'
import { useCatalogoActivo } from './useCatalogoActivo'

const ROLES_PRODUCCION: readonly RolApp[] = ['responsable_centro', 'campo', 'mvz', 'direccion', 'compras', 'comercial']
const ROLES_LOGISTICA_VER: readonly RolApp[] = ['responsable_centro', 'logistica', 'direccion', 'comercial', 'administracion']

interface Destino {
  a: string
  texto: string
  detalle: string
  icono: NombreIcono
}

/** Más: lo que no cabe en la barra de abajo, los envíos, la ayuda y tu cuenta. */
export function PaginaMas() {
  const { persona, sesion, roles, centroActivo } = useSesion()
  const puedeIrAMando = espaciosPermitidos(roles).includes('mando')
  const modoDemo = useModoDemo()
  const { porEnviar, conError } = useEstadoCola(sesion?.user?.id ?? null)
  const revisaDatos = tieneAlgunRol(roles, ROLES_DATOS_POR_REVISAR)
  const { catalogo } = useCatalogoActivo()
  const vePendientes = tieneAlgunRol(roles, ROLES_VEN_PENDIENTES) && centroActivo !== null
  const { incidencias } = usePendientesCentro(vePendientes ? centroActivo.id : null, fechaHoyMexico())
  // Una sección aparece si su rutina aplica a este centro (plantillas_rutina.centros).
  const aplica = (codigo: string) =>
    catalogo?.plantillas.some((p) => p.codigo === codigo && Boolean(catalogo.centro?.codigo) && (p.centros ?? []).includes(catalogo.centro?.codigo ?? '')) ?? false
  const produccion = tieneAlgunRol(roles, ROLES_PRODUCCION)
  const logistica = tieneAlgunRol(roles, ROLES_LOGISTICA_VER)
  const operacion: Destino[] = []
  if (vePendientes) {
    const abiertos = incidencias.filter((i) => !estaCerrada(i.estado))
    const urgentes = abiertos.filter((i) => i.prioridad === 'urgente').length
    operacion.push({
      a: '/centros/pendientes-centro',
      texto: 'Pendientes del centro',
      detalle:
        abiertos.length === 0
          ? 'Lo que falta, lo que hay que enviar y lo que hay que arreglar'
          : [plural(abiertos.length, 'abierto', 'abiertos'), urgentes > 0 ? plural(urgentes, 'urgente', 'urgentes') : null].filter(Boolean).join(', '),
      icono: 'lista',
    })
  }
  if (tieneAlgunRol(roles, ROLES_VEN_INFORME) && aplica('R-21')) {
    operacion.push({ a: '/centros/informe', texto: 'Informe semanal', detalle: 'Las cifras de sábado a viernes y su firma', icono: 'reportes' })
  }
  if (produccion) operacion.push({ a: '/centros/vacunas', texto: 'Vacunas', detalle: 'Lo vencido y lo que sigue', icono: 'jeringa' })
  if (produccion && aplica('R-04')) operacion.push({ a: '/centros/incubacion', texto: 'Incubación', detalle: 'Cargas, nacedora y eclosión', icono: 'incubadora' })
  if (logistica && aplica('R-14')) operacion.push({ a: '/centros/vehiculos', texto: 'Vehículos', detalle: 'Kilometraje y salidas', icono: 'abasto' })
  if (logistica && aplica('R-15')) operacion.push({ a: '/centros/entregas', texto: 'Entregas', detalle: 'A clientes, CEDIS y otros centros', icono: 'inventario' })
  if (tieneAlgunRol(roles, [...ROLES_LOGISTICA_VER, 'compras']) && aplica('R-16')) {
    operacion.push({ a: '/centros/acopio', texto: 'Acopio', detalle: 'Huevo recibido y merma', icono: 'parvadas' })
  }
  if (tieneAlgunRol(roles, ROLES_CAJA)) operacion.push({ a: '/centros/caja', texto: 'Caja chica', detalle: 'Gastos con su comprobante', icono: 'efectivo' })

  if (centroActivo && tieneAlgunRol(roles, ROLES_VISITAS)) {
    operacion.push({ a: '/centros/visitas', texto: 'Visitas al centro', detalle: 'Quién entró y si se desinfectó', icono: 'cuenta' })
  }
  if (centroActivo && tieneAlgunRol(roles, ROLES_CASOS_CENTRO)) {
    operacion.push({ a: '/centros/clientes', texto: 'Clientes', detalle: 'Lo que reportan y lo que piden', icono: 'cuenta' })
  }

  const enEspera = porEnviar === 0 ? 'Nada en espera' : conError > 0 ? `${porEnviar} en espera, ${conError} con error` : `${porEnviar} en espera`

  return (
    <div className="flex flex-col gap-8">
      {operacion.length > 0 ? (
        <Seccion titulo="Operación">
          <ListaFilas>
            {operacion.map((o) => (
              <FilaLista key={o.a} a={o.a} icono={o.icono} titulo={o.texto} detalle={o.detalle} />
            ))}
          </ListaFilas>
        </Seccion>
      ) : null}

      <Seccion titulo="Envíos">
        <ListaFilas>
          <FilaLista a="/centros/pendientes" icono={conError > 0 ? 'error' : 'enviado'} tono={conError > 0 ? 'error' : 'normal'} titulo="Por enviar" detalle={enEspera} />
          {revisaDatos ? (
            <FilaLista a="/centros/choques" icono="cambiar" titulo="Datos por revisar" detalle="Números que se repiten o que no cuadran" />
          ) : null}
        </ListaFilas>
      </Seccion>

      <Seccion titulo="Ayuda">
        <ListaFilas>
          <FilaLista a="/centros/ayuda" icono="informacion" titulo="Ayuda" detalle="Repetir el recorrido, dudas e instalar la app" />
        </ListaFilas>
      </Seccion>

      <Seccion titulo="Tu cuenta">
        <div className="text-base">
          <p className="text-lg font-bold wrap-anywhere">{persona?.nombre ?? sesion?.user.email ?? ''}</p>
          {roles.length > 0 ? <p className="text-tinta-2">{roles.map((r) => ETIQUETAS_ROL[r]).join(', ')}</p> : null}
        </div>
        <ListaFilas>
          {puedeIrAMando ? <FilaLista a="/mando" icono="red" titulo="Ir a Mando" /> : null}
          <FilaLista a="/cambiar-contrasena" estadoEnlace={{ desde: '/centros/mas' }} icono="llave" titulo="Cambiar contraseña" />
          <FilaLista a="/salir" icono="salir" titulo="Salir" />
        </ListaFilas>
      </Seccion>

      {modoDemo ? (
        <Seccion titulo="Datos de demostración">
          <p className="text-base">Son inventados y viven solo en este dispositivo. Si los reinicias, vuelven los del inicio.</p>
          <BotonReiniciarDemo />
        </Seccion>
      ) : null}
    </div>
  )
}
