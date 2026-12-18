import { EstadoVacio } from '../../components/EstadoVacio'
import { SeccionCatalogos } from '../admin/SeccionCatalogos'
import { useSesion } from '../../lib/supabase/sesionContexto'

/**
 * Mando → Administración. Bloque 1: sección Catálogos (RF-ADM-01).
 * Usuarios y Umbrales los agrega el bloque 4 (quedan señaladas como «próximamente»).
 * SUPUESTO: esta sección es para personal interno de oficina y también le habla de «tú».
 */
export function PaginaAdministracion() {
  const { cliente } = useSesion()
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Secciones de administración">
        <ul className="flex flex-wrap gap-2 border-b-2 border-pulpa pb-3">
          <li>
            <span
              aria-current="page"
              className="inline-flex min-h-12 items-center rounded-xl bg-boton px-4 text-base font-semibold text-white"
            >
              Catálogos
            </span>
          </li>
          {/* El bloque 4 convierte estas dos en enlaces a sus pantallas. */}
          <li>
            <span aria-disabled="true" className="inline-flex min-h-12 items-center rounded-xl border-2 border-dashed border-tinta-2 px-4 text-base text-tinta-2">
              Usuarios (próximamente)
            </span>
          </li>
          <li>
            <span aria-disabled="true" className="inline-flex min-h-12 items-center rounded-xl border-2 border-dashed border-tinta-2 px-4 text-base text-tinta-2">
              Umbrales (próximamente)
            </span>
          </li>
        </ul>
      </nav>
      {cliente ? (
        <SeccionCatalogos cliente={cliente} />
      ) : (
        <EstadoVacio nota="Falta configurar la conexión" detalle="Sin conexión con la base no se pueden ver ni cambiar los catálogos." />
      )}
    </div>
  )
}
