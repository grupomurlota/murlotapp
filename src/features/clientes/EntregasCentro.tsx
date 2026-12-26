import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { cargarEntregas, permisosPedidos } from './datosPedidos'
import { EntregasPedidos } from './EntregasPedidos'

/**
 * Centros → Más → Clientes → Entregas (RF-POR-10): las de los pedidos que entrega el centro. Logística las registra; el
 * responsable las ve.
 * SUPUESTO: pide señal y no se guarda en el celular, porque trae datos de clientes. Si se va al guardar, lo escrito sigue
 * en la pantalla.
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
  // Al volver la señal se pide otra vez.
  const enLinea = useEnLinea()
  const cargar = useCallback(async () => {
    if (!enLinea) throw new Error('Sin señal.')
    return cargarEntregas(cliente, centroId)
  }, [cliente, centroId, enLinea])
  const { datos, error, recargar } = useCarga(cargar)
  return (
    <div className="flex flex-col gap-6">
      {!enLinea ? (
        <Aviso tipo="info" icono="sinSenal">
          {datos ? 'Sin señal: puede faltar lo más reciente. Para guardar una entrega, espera a que vuelva.' : 'Las entregas aparecen cuando vuelva la señal.'}
        </Aviso>
      ) : error ? (
        <ErrorCarga mensaje={error} alReintentar={recargar} />
      ) : !datos ? (
        <Cargando texto="Cargando entregas…" />
      ) : null}
      {datos ? <EntregasPedidos cliente={cliente} entregas={datos} puedeRegistrar={puedeRegistrar} alCambiar={recargar} /> : null}
    </div>
  )
}
