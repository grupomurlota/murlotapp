import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { fechaCorta } from '../../lib/dominio/fechas'
import { estaTerminada, resumenProductos } from '../../lib/dominio/solicitudes'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { usePortal, type OrganizacionPortal } from './contextoPortal'
import { textoEstado, type SolicitudPortal } from './datosSolicitudes'
import { ErrorPedido } from './ErrorPedido'
import { pedirPortal, usePedidoPortal } from './usePedidoPortal'

/** Portal → Solicitudes (RF-POR-06): las de la organización, con en qué va cada una, y el botón para pedir otra. */
export function PaginaSolicitudes() {
  const { organizacion } = usePortal()
  return <Lista key={organizacion.id} organizacion={organizacion} />
}

function Lista({ organizacion }: { organizacion: OrganizacionPortal }) {
  const pedir = useCallback((c: SupabaseClient) => pedirPortal<SolicitudPortal[]>(c, 'portal_solicitudes', { p_org: organizacion.id }), [organizacion.id])
  const pedido = usePedidoPortal(pedir)
  const { datos } = pedido
  const esAdministrador = organizacion.rol === 'cliente_admin'

  const seccion = (titulo: string, solicitudes: SolicitudPortal[]) =>
    solicitudes.length > 0 ? (
      <Seccion titulo={titulo}>
        <ListaCorta
          nombre="solicitudes"
          filas={solicitudes.map((s) => (
            <FilaLista
              key={s.id}
              a={`/portal/solicitudes/${s.id}`}
              titulo={resumenProductos(s.productos)}
              detalle={textoEstado(s, esAdministrador)}
              masDetalle={
                <>
                  <span className="block">{`Folio ${s.folio}, ${fechaCorta(fechaHoyMexico(new Date(s.creada_en)))}`}</span>
                  {s.medio ? <span className="block">Registrada por Murlota a su petición</span> : null}
                </>
              }
            />
          ))}
        />
      </Seccion>
    ) : null

  return (
    <div className="flex flex-col gap-6">
      <EnlaceBoton to="/portal/solicitudes/nueva" tamano="captura" ancho>
        <Icono nombre="sumar" className="size-6" />
        Hacer una solicitud
      </EnlaceBoton>
      <ErrorPedido que="sus solicitudes" pedido={pedido} />
      {pedido.cargando && !datos ? <Cargando /> : null}
      {datos?.length === 0 ? (
        <EstadoVacio vacia nota="Aún no hay solicitudes" detalle="Elija productos del catálogo y le enviaremos una cotización." />
      ) : null}
      {datos ? seccion('En curso', datos.filter((s) => !estaTerminada(s.estado))) : null}
      {datos ? seccion('Anteriores', datos.filter((s) => estaTerminada(s.estado))) : null}
    </div>
  )
}
