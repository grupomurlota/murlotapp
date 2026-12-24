import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { TarjetaParvada } from '../../components/TarjetaParvada'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { Parvada } from '../../lib/supabase/tipos'
import { avisoVacunas, numerosPegados, recordatorioVacunas } from './operacion/textos'
import { useOperacionActiva } from './operacion/useOperacionActiva'
import { ROLES_PARVADA, ROLES_VEN_PARVADAS } from './permisosCentros'

/**
 * Parvadas activas del centro con edad y aves de hoy (RF-CEN-08). Sirve sin señal con lo guardado
 * en el celular. La lista va primero: dar de alta una parvada es raro y además necesita señal. Las cerradas
 * quedan al final, plegadas: ahí se anula un cierre que se registró por error.
 */
export function PaginaParvadas() {
  const { catalogo, aviso, operacion, hoy } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  // Sin permiso la lista llega vacía: decir «aún no hay» sería falso.
  if (!tieneAlgunRol(roles, ROLES_VEN_PARVADAS)) {
    return <EstadoVacio nota="Tu rol no incluye ver las parvadas" detalle="Las llevan el responsable del centro, campo y el MVZ." />
  }
  const daDeAlta = tieneAlgunRol(roles, ROLES_PARVADA)
  const aves = new Map((operacion?.aves ?? []).map((a) => [a.parvada_id, a]))
  const calendario = operacion?.calendario ?? []
  const lineas = new Map(catalogo.lineas.map((l) => [l.id, l.nombre]))
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  const parvadas = catalogo.parvadas
    .filter((p) => p.activa)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es-MX', { numeric: true }))

  const cerradas = catalogo.parvadas
    .filter((p) => !p.activa && p.cerrada_en)
    .sort((a, b) => (b.cerrada_en ?? '').localeCompare(a.cerrada_en ?? '') || a.codigo.localeCompare(b.codigo, 'es-MX', { numeric: true }))

  const alta = (variante: 'primario' | 'secundario') => (
    <EnlaceBoton to="/centros/parvadas/nueva" variante={variante} tamano="captura" ancho={variante === 'secundario'}>
      <Icono nombre="sumar" className="size-6" />
      Nueva parvada
    </EnlaceBoton>
  )

  if (parvadas.length + cerradas.length === 0) {
    return (
      <EstadoVacio
        vacia
        nota="Aún no hay parvadas"
        detalle={daDeAlta ? 'Da de alta la primera para llevar sus aves y sus vacunas.' : 'Las da de alta el responsable del centro o el MVZ.'}
        accion={daDeAlta ? alta('primario') : undefined}
      />
    )
  }

  const lista = (filas: Parvada[]) => (
    <ul role="list" className="border-b-2 border-linea">
      {filas.map((p) => (
        <li key={p.id}>
          <TarjetaParvada
            codigo={p.codigo}
            linea={p.linea_id ? (lineas.get(p.linea_id) ?? null) : null}
            area={p.area_id ? (areas.get(p.area_id) ?? null) : null}
            etapa={etiquetaEtapa(p.etapa)}
            edad={numerosPegados(textoEdadSeguro(p.fecha_nacimiento, hoy))}
            hembras={p.hembras_iniciales}
            machos={p.machos_iniciales}
            hembrasActuales={aves.get(p.id)?.hembras_actuales ?? null}
            machosActuales={aves.get(p.id)?.machos_actuales ?? null}
            aproximado={aves.get(p.id)?.aproximado}
            alerta={avisoVacunas(calendario.filter((v) => v.parvada_id === p.id))}
            recordatorio={recordatorioVacunas(calendario.filter((v) => v.parvada_id === p.id))}
            cerrada={!p.activa && p.cerrada_en ? `Cerrada el ${fechaConAnio(p.cerrada_en)}` : null}
            a={`/centros/parvadas/${p.id}`}
          />
        </li>
      ))}
    </ul>
  )

  return (
    <div className="flex flex-col gap-6">
      {parvadas.length > 0 ? (
        <Seccion titulo={parvadas.length === 1 ? '1 parvada activa' : `${parvadas.length} parvadas activas`}>{lista(parvadas)}</Seccion>
      ) : (
        <EstadoVacio nota="No hay parvadas activas" />
      )}
      {daDeAlta ? alta(parvadas.length > 0 ? 'secundario' : 'primario') : null}
      {cerradas.length > 0 ? (
        <SeccionPlegada titulo="Cerradas" detalle={cerradas.length === 1 ? '1 parvada' : `${cerradas.length} parvadas`}>
          {lista(cerradas)}
        </SeccionPlegada>
      ) : null}
    </div>
  )
}
