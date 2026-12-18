import { Link, useSearchParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DetalleCentro } from './DetalleCentro'
import { LineasGeneticas } from './LineasGeneticas'
import { ListaCentros } from './ListaCentros'

type Catalogo = 'centros' | 'lineas'

const CATALOGOS: { valor: Catalogo; etiqueta: string; busqueda: string }[] = [
  { valor: 'centros', etiqueta: 'Centros', busqueda: '' },
  { valor: 'lineas', etiqueta: 'Líneas genéticas', busqueda: '?catalogo=lineas' },
]

/**
 * Catálogos de la red (RF-ADM-01): centros (con módulos, áreas y plan semanal) y líneas genéticas.
 * La vista vive en la dirección (`?catalogo=lineas`, `?centro=<id>`) para que el botón Atrás funcione.
 * Quién puede cambiar qué lo decide la base (permisos por fila); si rechaza, se avisa en pantalla.
 */
export function SeccionCatalogos({ cliente }: { cliente: SupabaseClient }) {
  const [parametros] = useSearchParams()
  const centroId = parametros.get('centro')
  const catalogo: Catalogo = parametros.get('catalogo') === 'lineas' ? 'lineas' : 'centros'

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Catálogos">
        <ul className="flex flex-wrap gap-2">
          {CATALOGOS.map((c) => {
            const actual = c.valor === catalogo
            return (
              <li key={c.valor}>
                <Link
                  to={{ search: c.busqueda }}
                  aria-current={actual ? 'page' : undefined}
                  className={`inline-flex min-h-12 items-center rounded-xl px-4 font-semibold no-underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta ${
                    actual ? 'bg-noche text-white' : 'border-2 border-boton bg-costal text-boton hover:bg-pulpa hover:text-noche'
                  }`}
                >
                  {c.etiqueta}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      {catalogo === 'lineas' ? (
        <LineasGeneticas cliente={cliente} />
      ) : centroId ? (
        <DetalleCentro key={centroId} cliente={cliente} centroId={centroId} />
      ) : (
        <ListaCentros cliente={cliente} />
      )}
    </div>
  )
}
