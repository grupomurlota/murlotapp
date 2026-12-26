import { Navigate, useParams, useSearchParams } from 'react-router'
import { EstadoVacio } from '../../components/EstadoVacio'
import { SeccionCatalogos } from '../admin/SeccionCatalogos'
import { SeccionProductos } from '../admin/SeccionProductos'
import { SeccionRutinas } from '../admin/SeccionRutinas'
import { SeccionUmbrales } from '../admin/SeccionUmbrales'
import { SeccionUsuarios } from '../admin/SeccionUsuarios'
import {
  ROLES_CATALOGOS,
  ROLES_CUENTAS,
  ROLES_INSUMOS,
  ROLES_UMBRALES,
  ROLES_VEN_INSUMOS,
  ROLES_VEN_UMBRALES,
  tieneAlgunRol,
  type RolApp,
} from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { Pestanas, type Pestana } from './Pestanas'

const BASE = '/mando/administracion'

interface SeccionAdmin extends Pestana {
  id: 'centros' | 'lineas' | 'usuarios' | 'umbrales' | 'productos' | 'rutinas'
  a: string
  /** Quién la ve. */
  roles: readonly RolApp[]
}

/** Las secciones, en el orden de las pestañas. Una sección nueva se agrega aquí, con sus roles. */
const SECCIONES_ADMIN: readonly SeccionAdmin[] = [
  { id: 'centros', etiqueta: 'Centros', a: BASE, roles: ROLES_CATALOGOS },
  { id: 'lineas', etiqueta: 'Líneas', resto: 'genéticas', a: `${BASE}?catalogo=lineas`, roles: ROLES_CATALOGOS },
  { id: 'usuarios', etiqueta: 'Usuarios', a: `${BASE}/usuarios`, roles: ROLES_CATALOGOS },
  { id: 'umbrales', etiqueta: 'Umbrales', a: `${BASE}/umbrales`, roles: ROLES_VEN_UMBRALES },
  { id: 'productos', etiqueta: 'Productos', a: `${BASE}/productos`, roles: ROLES_VEN_INSUMOS },
  { id: 'rutinas', etiqueta: 'Rutinas', a: `${BASE}/rutinas`, roles: ROLES_CATALOGOS },
]

/** La sección que pide la dirección. Sin sección, la primera que le toca a la persona. */
function seccionPedida(seccion: string | undefined, lineas: boolean, visibles: readonly SeccionAdmin[]): SeccionAdmin | undefined {
  if (seccion === undefined && !lineas) return visibles[0]
  if (seccion === undefined || seccion === 'catalogos') return visibles.find((s) => s.id === (lineas ? 'lineas' : 'centros'))
  // Centros y Líneas no tienen dirección propia: van por `?catalogo`.
  return visibles.find((s) => s.a === `${BASE}/${seccion}`)
}

/**
 * Mando → Administración: Centros y Líneas genéticas (RF-ADM-01), Usuarios (RF-ACC-05), Umbrales (RF-ADM-04),
 * Productos (RF-CEN-10) y Rutinas (RF-ADM-02), en una sola fila de pestañas. Cada persona ve solo las suyas: el MVZ, Umbrales;
 * Compras, Productos.
 * La base y la Edge Function vuelven a revisar cada cambio.
 * SUPUESTO: esta sección es para personal interno de oficina y también le habla de «tú».
 */
export function PaginaAdministracion() {
  const { cliente, sesion, roles, membresias } = useSesion()
  const { seccion } = useParams()
  const [parametros] = useSearchParams()
  const visibles = SECCIONES_ADMIN.filter((s) => tieneAlgunRol(roles, s.roles))
  const abierta = seccionPedida(seccion, parametros.get('catalogo') === 'lineas', visibles)?.id
  if (!abierta) return <Navigate to={BASE} replace />
  // Las cuentas reservadas solo las cambia quien tiene Dirección y admin_app de red sin fecha de fin.
  const puedeReservados = (['direccion', 'admin_app'] as const).every((rol) =>
    membresias.some((m) => m.rol === rol && !m.centro_id && !m.hasta),
  )

  return (
    <div className="flex flex-col gap-6">
      {/* Con una sola sección (el MVZ, Compras) no hay nada que elegir. */}
      {visibles.length > 1 ? <Pestanas etiqueta="Secciones de administración" pestanas={visibles} abierta={abierta} /> : null}
      {!cliente ? (
        <EstadoVacio nota="Falta configurar la conexión" detalle="Sin conexión con la base no se puede ver ni cambiar la administración." />
      ) : abierta === 'centros' || abierta === 'lineas' ? (
        <SeccionCatalogos cliente={cliente} puedeSocio={membresias.some((m) => m.rol === 'direccion' && !m.centro_id)} />
      ) : abierta === 'productos' ? (
        <SeccionProductos cliente={cliente} puedeEditar={tieneAlgunRol(roles, ROLES_INSUMOS)} />
      ) : abierta === 'rutinas' ? (
        <SeccionRutinas cliente={cliente} puedeEditar={tieneAlgunRol(roles, ROLES_CUENTAS)} />
      ) : abierta === 'usuarios' ? (
        <SeccionUsuarios
          cliente={cliente}
          puedeEditar={tieneAlgunRol(roles, ROLES_CUENTAS)}
          puedeReservados={puedeReservados}
          miId={sesion?.user.id ?? null}
        />
      ) : (
        <SeccionUmbrales cliente={cliente} puedeEditar={tieneAlgunRol(roles, ROLES_UMBRALES)} />
      )}
    </div>
  )
}
