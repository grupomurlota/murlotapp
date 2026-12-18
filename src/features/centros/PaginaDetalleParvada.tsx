import { useParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useCatalogoActivo } from './useCatalogoActivo'

const numero = new Intl.NumberFormat('es-MX')

/** Detalle de una parvada. El historial de movimientos y la edición llegan en el bloque 3. */
export function PaginaDetalleParvada() {
  const { id } = useParams()
  const { catalogo, aviso } = useCatalogoActivo()
  if (aviso || !catalogo) return <>{aviso}</>

  const volver = (
    <EnlaceBoton to="/centros/parvadas" variante="secundario">
      <Icono nombre="parvadas" className="size-5" />
      Volver a parvadas
    </EnlaceBoton>
  )

  const parvada = catalogo.parvadas.find((p) => p.id === id)
  if (!parvada) {
    return <EstadoVacio nota="No encontramos esta parvada en tu centro" accion={volver} />
  }

  const linea = catalogo.lineas.find((l) => l.id === parvada.linea_id)
  const area = catalogo.areas.find((a) => a.id === parvada.area_id)
  let nacimiento = parvada.fecha_nacimiento
  try {
    nacimiento = fechaConAnio(parvada.fecha_nacimiento)
  } catch {
    // Se muestra la fecha tal cual si no tiene el formato esperado.
  }

  const datos: [string, string][] = [
    ['Línea genética', linea ? `${linea.nombre}${linea.color_huevo ? ` (huevo ${linea.color_huevo.toLowerCase()})` : ''}` : 'Sin línea'],
    ['Área actual', area?.nombre ?? 'Sin área'],
    ['Etapa', etiquetaEtapa(parvada.etapa)],
    ['Edad', textoEdadSeguro(parvada.fecha_nacimiento, fechaHoyMexico())],
    ['Fecha de nacimiento', nacimiento],
    ['Lote de origen', parvada.lote_origen ?? 'Sin dato'],
    ['Hembras iniciales', numero.format(parvada.hembras_iniciales)],
    ['Machos iniciales', numero.format(parvada.machos_iniciales)],
    ['Destino', parvada.destino === 'cliente' ? 'Cliente' : 'Propia'],
  ]

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-titulo text-3xl font-extrabold break-words">{parvada.codigo}</h2>
      <Tarjeta>
        <dl className="flex flex-col divide-y divide-costal">
          {datos.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 py-2 text-base">
              <dt className="text-tinta-2">{etiqueta}</dt>
              <dd className="font-semibold">{valor}</dd>
            </div>
          ))}
        </dl>
      </Tarjeta>
      <Tarjeta titulo="Movimientos">
        <EstadoVacio
          nota="Aquí verás los traslados y salidas de esta parvada muy pronto"
          detalle="El historial de movimientos y la edición de la parvada llegan en la siguiente versión."
        />
      </Tarjeta>
      <div>{volver}</div>
    </div>
  )
}
