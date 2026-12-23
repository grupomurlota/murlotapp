import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { nombreCentro } from '../../lib/nombreCentro'
import { ErrorCarga } from './Avisos'
import { listarCentros } from './datosCatalogos'
import { InsigniaActivo } from './InsigniaActivo'
import { useCarga } from './useCarga'

/** Lista de centros con su estado. Cada renglón abre su detalle (datos, módulos, áreas y plan semanal). */
export function ListaCentros({ cliente }: { cliente: SupabaseClient }) {
  const cargar = useCallback(() => listarCentros(cliente), [cliente])
  const { datos: centros, cargando, error, recargar } = useCarga(cargar)

  if (cargando) return <Cargando texto="Cargando centros…" />
  if (error) return <ErrorCarga mensaje={error} alReintentar={recargar} />
  if (!centros || centros.length === 0) {
    return <EstadoVacio nota="Todavía no hay centros que puedas ver" detalle="Los centros nuevos los agrega el equipo de la app." />
  }

  // Primero los que ya trabajan con la app; dentro de cada grupo, por nombre.
  const orden = [...centros].sort((a, b) => Number(enUso(b)) - Number(enUso(a)))
  return (
    // Cuelga de la línea de las pestañas: otra línea gruesa justo debajo sobraría.
    <ListaFilas aria-label="Centros" className="-mt-4 [&>:first-child]:border-t-0">
      {orden.map((c) => (
        <FilaLista
          key={c.id}
          a={{ search: `?centro=${encodeURIComponent(c.id)}` }}
          titulo={nombreCentro(c.nombre)}
          nivel={2}
          detalle={[c.municipio, c.estado].filter(Boolean).join(', ')}
          masDetalle={`Código ${c.codigo}`}
          // No se toca aparte: es el estado, a la derecha del renglón.
          accion={c.archivado_en ? <InsigniaActivo activo={false} textoInactivo="Archivado" /> : <InsigniaActivo activo={c.activo} />}
        />
      ))}
    </ListaFilas>
  )
}

const enUso = (c: { activo: boolean; archivado_en: string | null }) => c.activo && !c.archivado_en
