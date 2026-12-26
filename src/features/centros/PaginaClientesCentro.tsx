import { useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { plural } from '../../components/trenteraConteo'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import type { CentroResumen } from '../../lib/supabase/tipos'
import { usePantalla } from '../../lib/usePantalla'
import { ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { claveBorrador, leerBorrador } from '../casos/borradores'
import { useAlVolver } from '../casos/useAlVolver'
import { CasoIncidencia } from '../clientes/CasoIncidencia'
import { cargarBandeja, type Caso } from '../clientes/datosCasos'
import { FilaCaso } from '../clientes/FilaCaso'
import { SolicitudesCentro } from '../clientes/SolicitudesCentro'

/**
 * Centros → Más → Clientes: los casos y las solicitudes de las granjas que atiende el centro, y las entregas a empresas. Logística contesta los
 * casos de entregas; el responsable solo los ve. Va en dos rutas, la lista y `/:id`, que abre un caso.
 *
 * SUPUESTO: pide señal, porque contestar no es una captura. La respuesta escrita se guarda en el celular y se envía con
 * un toque cuando vuelve.
 */
export function PaginaClientesCentro() {
  const { cliente, centroActivo } = useSesion()
  const { id } = useParams()
  if (!cliente || !centroActivo) {
    return <EstadoVacio nota="Aún no tienes un centro asignado" detalle="Pide a quien administra la app que te asigne a tu centro." />
  }
  const casos = <Casos key={centroActivo.id} cliente={cliente} centro={centroActivo} id={id} />
  if (id) return casos
  return (
    <div className="flex flex-col gap-8">
      <Seccion titulo="Casos">{casos}</Seccion>
      <SolicitudesCentro />
      <ListaFilas fuerte>
        <FilaLista a="/centros/clientes/entregas" icono="abasto" titulo="Entregas" detalle="Los pedidos de empresas que entrega tu centro" />
      </ListaFilas>
    </div>
  )
}

function Casos({ cliente, centro, id }: { cliente: SupabaseClient; centro: CentroResumen; id: string | undefined }) {
  const { sesion } = useSesion()
  const enLinea = useEnLinea()
  // Al volver la señal se pide otra vez.
  const cargar = useCallback(() => (enLinea ? cargarBandeja(cliente) : Promise.reject(new Error('Sin señal.'))), [cliente, enLinea])
  const { datos, error, recargar } = useCarga(cargar)
  useAlVolver(recargar)

  // Se ve el nombre de la granja: en Centros no se lee la organización del cliente.
  const granjaDe = (c: Caso) => (c.granja_id ? datos?.granjas.get(c.granja_id) : undefined)
  const casos = datos?.casos.filter((c) => granjaDe(c)?.centro_id === centro.id) ?? []
  const caso = casos.find((c) => c.id === id)
  usePantalla({ titulo: caso ? `Caso ${caso.folio}` : undefined })

  if (!datos) {
    if (!enLinea) return <EstadoVacio nota="Necesitas señal" detalle="Los casos de clientes aparecen cuando vuelva." />
    return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando casos…" />
  }
  const fallo = error && enLinea ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null

  if (id) {
    return (
      <div className="flex flex-col gap-5">
        {fallo}
        {caso ? (
          <CasoIncidencia key={caso.id} cliente={cliente} caso={caso} bandeja={datos} titulo={granjaDe(caso)!.nombre} conBorrador alCambiar={recargar} />
        ) : (
          <EstadoVacio
            nota="No encontramos este caso"
            detalle="Puede ser de otro centro o haberse cerrado hace tiempo."
            accion={
              <EnlaceBoton to="/centros/clientes" replace tamano="captura">
                Ver los casos
              </EnlaceBoton>
            }
          />
        )}
      </div>
    )
  }

  const abiertos = casos.filter((c) => c.estado !== 'cerrada')
  const cerrados = casos.filter((c) => c.estado === 'cerrada')
  const fila = (c: Caso) => (
    <FilaCaso
      key={c.id}
      caso={c}
      bandeja={datos}
      a={`/centros/clientes/${c.id}`}
      titulo={granjaDe(c)!.nombre}
      conBorrador={leerBorrador(claveBorrador(sesion?.user.id ?? '', c.id)) !== null}
    />
  )
  return (
    <div className="flex flex-col gap-5">
      {fallo}
      {abiertos.length > 0 ? (
        <ListaFilas aria-label="Casos abiertos">
          {abiertos.map(fila)}
        </ListaFilas>
      ) : (
        <EstadoVacio vacia nota="Ningún caso abierto" detalle="Aquí ves lo que reportan los clientes de las granjas que atiende tu centro." />
      )}
      {cerrados.length > 0 ? (
        <SeccionPlegada titulo="Cerrados" detalle={plural(cerrados.length, 'caso', 'casos')}>
          <ListaFilas>{cerrados.map(fila)}</ListaFilas>
        </SeccionPlegada>
      ) : null}
    </div>
  )
}
