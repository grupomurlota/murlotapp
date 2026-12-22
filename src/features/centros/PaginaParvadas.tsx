import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { TarjetaParvada } from '../../components/TarjetaParvada'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useOperacionActiva } from './operacion/useOperacionActiva'
import { ROLES_PARVADA } from './permisosCentros'

/**
 * Parvadas activas del centro con edad y aves de hoy (RF-CEN-08). Sirve sin señal con lo guardado
 * en el celular.
 */
export function PaginaParvadas() {
  const { catalogo, aviso, operacion, hoy } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  const daDeAlta = tieneAlgunRol(roles, ROLES_PARVADA)
  const alta = daDeAlta ? (
    <EnlaceBoton to="/centros/parvadas/nueva" tamano="captura" ancho>
      <Icono nombre="sumar" className="size-6" />
      Nueva parvada
    </EnlaceBoton>
  ) : null
  const aves = new Map((operacion?.aves ?? []).map((a) => [a.parvada_id, a]))
  const lineas = new Map(catalogo.lineas.map((l) => [l.id, l.nombre]))
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  const parvadas = catalogo.parvadas
    .filter((p) => p.activa)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es-MX', { numeric: true }))

  if (parvadas.length === 0) {
    return (
      <EstadoVacio nota="Aún no hay parvadas aquí" accion={alta ?? undefined} />
    )
  }

  return (
    <section aria-labelledby="titulo-parvadas" className="flex flex-col gap-3">
      {alta}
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
              hembrasActuales={aves.get(p.id)?.hembras_actuales ?? null}
              machosActuales={aves.get(p.id)?.machos_actuales ?? null}
              a={`/centros/parvadas/${p.id}`}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
