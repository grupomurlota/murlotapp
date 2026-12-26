import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { encolarEntrega, useEntregasCentro } from '../../lib/offline/entregasCentro'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ErrorCarga } from '../admin/Avisos'
import { cuandoFue } from '../centros/formatoHora'
import { cargarEntregas, permisosPedidos } from './datosPedidos'
import { EntregasPedidos } from './EntregasPedidos'

/**
 * Centros → Más → Clientes → Entregas (RF-POR-10): las de los pedidos que entrega el centro. Logística las registra; el
 * responsable las ve. Sin señal se ven las que faltan por hacer, como estaban en la última descarga, y lo que se registre
 * se envía solo cuando vuelva.
 */
export function EntregasCentro() {
  const { cliente, membresias, centroActivo } = useSesion()
  const permisos = permisosPedidos(membresias, centroActivo?.id)
  if (!cliente || !centroActivo || !permisos.ver) {
    return <EstadoVacio nota="Aquí no hay entregas para ti" detalle="Las ven el responsable y logística de cada centro." />
  }
  return <Contenido key={centroActivo.id} cliente={cliente} centroId={centroActivo.id} puedeRegistrar={permisos.registrar} />
}

function Contenido({ cliente, centroId, puedeRegistrar }: { cliente: SupabaseClient; centroId: string; puedeRegistrar: boolean }) {
  const { sesion, persona } = useSesion()
  const autorId = sesion?.user?.id ?? persona?.id ?? null
  const enLinea = useEnLinea()
  const { entregas, descargadoEn, cargando, error, reintentar } = useEntregasCentro(centroId, cargarEntregas)
  if (cargando) return <Cargando texto="Cargando entregas…" />
  return (
    <div className="flex flex-col gap-6">
      {!enLinea && descargadoEn ? (
        <Aviso tipo="info" icono="sinSenal" titulo={`Esta lista es de ${cuandoFue(descargadoEn)}`}>
          {puedeRegistrar ? 'Puedes registrar entregas: se envían solas al volver la señal. ' : ''}Las ya entregadas se ven con señal.
        </Aviso>
      ) : !enLinea ? (
        <EstadoVacio nota="Necesitas señal una vez para ver las entregas" detalle="Después quedan guardadas en este celular." />
      ) : error ? (
        <ErrorCarga
          mensaje={`No pudimos traer las entregas. ${descargadoEn ? `Esta lista es de ${cuandoFue(descargadoEn)}.` : 'Inténtalo de nuevo en un momento.'}`}
          alReintentar={reintentar}
        />
      ) : null}
      {descargadoEn || entregas.length > 0 ? (
        <EntregasPedidos
          cliente={cliente}
          entregas={entregas}
          puedeRegistrar={puedeRegistrar}
          guardar={(entrega, cambio, nuevas) => encolarEntrega(entrega, cambio, nuevas, autorId)}
          notaExito={enLinea ? undefined : 'Se envía sola cuando haya señal.'}
        />
      ) : null}
    </div>
  )
}
