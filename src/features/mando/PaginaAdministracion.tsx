import { Navigate, NavLink, useParams } from 'react-router'
import { EstadoVacio } from '../../components/EstadoVacio'
import { SeccionCatalogos } from '../admin/SeccionCatalogos'
import { SeccionUmbrales } from '../admin/SeccionUmbrales'
import { SeccionUsuarios } from '../admin/SeccionUsuarios'
import { ROLES_CATALOGOS, ROLES_CUENTAS, ROLES_UMBRALES, tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

type Seccion = 'catalogos' | 'usuarios' | 'umbrales'

/**
 * Mando → Administración: Catálogos (RF-ADM-01), Usuarios (RF-ACC-05) y Umbrales (RF-ADM-04).
 * Dirección y admin_app ven las tres; el MVZ solo Umbrales. La base y la Edge Function vuelven a
 * revisar cada cambio.
 * SUPUESTO: esta sección es para personal interno de oficina y también le habla de «tú».
 */
export function PaginaAdministracion() {
  const { cliente, sesion, roles, membresias } = useSesion()
  const { seccion } = useParams()
  const catalogos = tieneAlgunRol(roles, ROLES_CATALOGOS)
  const disponibles: { id: Seccion; etiqueta: string }[] = [
    ...(catalogos
      ? [
          { id: 'catalogos' as const, etiqueta: 'Catálogos' },
          { id: 'usuarios' as const, etiqueta: 'Usuarios' },
        ]
      : []),
    { id: 'umbrales', etiqueta: 'Umbrales' },
  ]
  const actual = (seccion ?? disponibles[0]!.id) as Seccion
  if (!disponibles.some((d) => d.id === actual)) return <Navigate to="/mando/administracion" replace />
  // Las cuentas reservadas solo las cambia quien tiene Dirección y admin_app de red sin fecha de fin.
  const puedeReservados = (['direccion', 'admin_app'] as const).every((rol) =>
    membresias.some((m) => m.rol === rol && !m.centro_id && !m.hasta),
  )

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Secciones de administración">
        <ul className="flex flex-wrap gap-2 border-b-2 border-pulpa pb-3">
          {disponibles.map((d) => (
            <li key={d.id}>
              <NavLink
                to={d.id === disponibles[0]!.id ? '/mando/administracion' : `/mando/administracion/${d.id}`}
                end
                aria-current={actual === d.id ? 'page' : undefined}
                className={`inline-flex min-h-12 items-center rounded-xl px-4 text-base font-semibold ${
                  actual === d.id ? 'bg-boton text-white' : 'border-2 border-tinta-2 bg-white text-tinta'
                }`}
              >
                {d.etiqueta}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {!cliente ? (
        <EstadoVacio nota="Falta configurar la conexión" detalle="Sin conexión con la base no se puede ver ni cambiar la administración." />
      ) : actual === 'catalogos' ? (
        <SeccionCatalogos cliente={cliente} />
      ) : actual === 'usuarios' ? (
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
