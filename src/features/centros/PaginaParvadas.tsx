import { EstadoVacio } from '../../components/EstadoVacio'
import { TarjetaParvada } from '../../components/TarjetaParvada'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useCatalogoActivo } from './useCatalogoActivo'

/** Parvadas activas del centro, con edad en semanas (sirve sin señal con lo guardado en el celular). */
export function PaginaParvadas() {
  const { catalogo, aviso } = useCatalogoActivo()
  if (aviso || !catalogo) return <>{aviso}</>

  const hoy = fechaHoyMexico()
  const lineas = new Map(catalogo.lineas.map((l) => [l.id, l.nombre]))
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  const parvadas = catalogo.parvadas
    .filter((p) => p.activa)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es-MX', { numeric: true }))

  if (parvadas.length === 0) {
    return (
      <EstadoVacio
        nota="Aún no hay parvadas aquí"
        detalle="El registro de parvadas nuevas llega en la siguiente versión."
      />
    )
  }

  return (
    <section aria-labelledby="titulo-parvadas" className="flex flex-col gap-3">
      <h2 id="titulo-parvadas" className="font-titulo text-2xl font-semibold">
        {parvadas.length === 1 ? '1 parvada activa' : `${parvadas.length} parvadas activas`}
      </h2>
      <ul className="flex flex-col gap-3">
        {parvadas.map((p) => (
          <li key={p.id}>
            <TarjetaParvada
              codigo={p.codigo}
              linea={p.linea_id ? (lineas.get(p.linea_id) ?? null) : null}
              area={p.area_id ? (areas.get(p.area_id) ?? null) : null}
              etapa={etiquetaEtapa(p.etapa)}
              edad={textoEdadSeguro(p.fecha_nacimiento, hoy)}
              hembras={p.hembras_iniciales}
              machos={p.machos_iniciales}
              a={`/centros/parvadas/${p.id}`}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
