import { useCallback } from 'react'
import { Link } from 'react-router'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorCarga } from './Avisos'
import { listarCentros } from './datosCatalogos'
import { useCarga } from './useCarga'
import { InsigniaActivo } from './InsigniaActivo'

/** Lista de centros con su estado. Cada uno abre su detalle (módulos, áreas y plan semanal). */
export function ListaCentros({ cliente }: { cliente: SupabaseClient }) {
  const cargar = useCallback(() => listarCentros(cliente), [cliente])
  const { datos: centros, cargando, error, recargar } = useCarga(cargar)

  if (cargando) return <Cargando texto="Cargando centros…" />
  if (error) return <ErrorCarga mensaje={error} alReintentar={recargar} />
  if (!centros || centros.length === 0) {
    return <EstadoVacio nota="Todavía no hay centros que puedas ver" detalle="Los centros se dan de alta desde la base de datos." />
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Centros">
      {centros.map((c) => {
        const lugar = [c.municipio, c.estado].filter(Boolean).join(', ')
        return (
          <li key={c.id} className="flex flex-col gap-3 rounded-2xl bg-pulpa p-4 text-tinta">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-titulo text-xl font-semibold">{c.nombre}</h3>
                <p className="text-base text-tinta-2">
                  Código {c.codigo}
                  {lugar ? ` · ${lugar}` : ''}
                </p>
              </div>
              {c.archivado_en ? <InsigniaActivo activo={false} textoInactivo="Archivado" /> : <InsigniaActivo activo={c.activo} />}
            </div>
            <Link
              to={{ search: `?centro=${encodeURIComponent(c.id)}` }}
              className="inline-flex min-h-12 items-center gap-2 self-start rounded-xl border-2 border-boton bg-costal px-4 font-semibold text-boton no-underline hover:bg-white hover:text-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
            >
              <Icono nombre="administracion" className="size-5" />
              <span>
                Administrar <span className="sr-only">{c.nombre}</span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
