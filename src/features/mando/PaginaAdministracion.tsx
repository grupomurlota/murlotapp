import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { EstadoVacio } from '../../components/EstadoVacio'
import { SeccionCatalogos } from '../admin/SeccionCatalogos'
import { SeccionUmbrales } from '../admin/SeccionUmbrales'
import { SeccionUsuarios } from '../admin/SeccionUsuarios'
import { ROLES_CATALOGOS, ROLES_CUENTAS, ROLES_UMBRALES, tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'

const BASE = '/mando/administracion'

interface Pestana {
  id: 'centros' | 'lineas' | 'usuarios' | 'umbrales'
  etiqueta: string
  /** Lo que sigue a la etiqueta; en el celular solo se oye, para que las cuatro quepan. */
  resto?: string
  a: string
}

/**
 * Mando → Administración: Centros y Líneas genéticas (RF-ADM-01), Usuarios (RF-ACC-05) y Umbrales
 * (RF-ADM-04), en una sola fila de pestañas. Dirección y admin_app ven todas; el MVZ solo Umbrales.
 * La base y la Edge Function vuelven a revisar cada cambio.
 * SUPUESTO: esta sección es para personal interno de oficina y también le habla de «tú».
 */
export function PaginaAdministracion() {
  const { cliente, sesion, roles, membresias } = useSesion()
  const { seccion } = useParams()
  const [parametros] = useSearchParams()
  const catalogos = tieneAlgunRol(roles, ROLES_CATALOGOS)
  const actual = (seccion ?? (catalogos ? 'catalogos' : 'umbrales')) as 'catalogos' | 'usuarios' | 'umbrales'
  if (!(catalogos ? ['catalogos', 'usuarios', 'umbrales'] : ['umbrales']).includes(actual)) return <Navigate to={BASE} replace />
  // Las cuentas reservadas solo las cambia quien tiene Dirección y admin_app de red sin fecha de fin.
  const puedeReservados = (['direccion', 'admin_app'] as const).every((rol) =>
    membresias.some((m) => m.rol === rol && !m.centro_id && !m.hasta),
  )

  const pestanas: Pestana[] = [
    { id: 'centros', etiqueta: 'Centros', a: BASE },
    { id: 'lineas', etiqueta: 'Líneas', resto: 'genéticas', a: `${BASE}?catalogo=lineas` },
    { id: 'usuarios', etiqueta: 'Usuarios', a: `${BASE}/usuarios` },
    { id: 'umbrales', etiqueta: 'Umbrales', a: `${BASE}/umbrales` },
  ]
  const abierta: Pestana['id'] = actual === 'catalogos' ? (parametros.get('catalogo') === 'lineas' ? 'lineas' : 'centros') : actual

  return (
    <div className="flex flex-col gap-6">
      {/* Con una sola sección (el MVZ) no hay nada que elegir. */}
      {catalogos ? (
        <nav aria-label="Secciones de administración" className="overflow-x-auto border-b-2 border-noche">
          <ul role="list" className="flex justify-between gap-2 sm:justify-start sm:gap-8">
            {pestanas.map((p) => (
              <li key={p.id} className="shrink-0">
                <Link
                  to={p.a}
                  aria-current={abierta === p.id ? 'page' : undefined}
                  className={`inline-flex min-h-12 min-w-12 items-center justify-center border-y-4 border-t-transparent text-base no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta ${
                    abierta === p.id ? 'border-b-noche font-bold text-noche' : 'border-b-transparent font-semibold text-tinta-2 hover:text-noche'
                  }`}
                >
                  <span>
                    {/* El espacio va fuera del texto oculto: adentro se pierde al leerlo. */}
                    {p.etiqueta} {p.resto ? <span className="max-sm:sr-only">{p.resto}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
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
