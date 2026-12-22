import { useParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Tarjeta } from '../../components/Tarjeta'
import { fechaConAnio, fechaCorta } from '../../lib/dominio/fechas'
import { etiquetaEtapa, textoEdadSeguro } from '../../lib/dominio/parvadas'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { urlCaptura } from './captura/logica'
import { NOMBRE_MOVIMIENTO, numero } from './operacion/formato'
import { useOperacionActiva } from './operacion/useOperacionActiva'
import { ROLES_MOVIMIENTO, ROLES_PARVADA, ROLES_VACUNA } from './permisosCentros'

/** Detalle de una parvada (RF-CEN-08): aves actuales, historia, vacunas y acciones. */
export function PaginaDetalleParvada() {
  const { id } = useParams()
  const { catalogo, aviso, operacion, hoy } = useOperacionActiva()
  const { roles } = useSesion()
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
  const areas = new Map(catalogo.areas.map((a) => [a.id, a.nombre]))
  let nacimiento = parvada.fecha_nacimiento
  try {
    nacimiento = fechaConAnio(parvada.fecha_nacimiento)
  } catch {
    // Se muestra la fecha tal cual si no tiene el formato esperado.
  }
  const aves = operacion?.aves.find((a) => a.parvada_id === parvada.id) ?? null
  const movimientos = (operacion?.movimientos ?? []).filter((m) => m.parvada_id === parvada.id)
  const vacunas = (operacion?.calendario ?? []).filter((v) => v.parvada_id === parvada.id && v.estado !== 'sin_registro')
  const pendientes = vacunas.filter((v) => v.estado === 'vencida' || v.estado === 'hoy' || v.estado === 'proxima')

  const datos: [string, string][] = [
    ['Línea genética', linea ? `${linea.nombre}${linea.color_huevo ? ` (huevo ${linea.color_huevo.toLowerCase()})` : ''}` : 'Sin línea'],
    ['Área actual', (parvada.area_id && areas.get(parvada.area_id)) || 'Sin área'],
    ['Etapa', etiquetaEtapa(parvada.etapa)],
    ['Edad', textoEdadSeguro(parvada.fecha_nacimiento, hoy)],
    ['Fecha de nacimiento', nacimiento],
    ['Lote de origen', parvada.lote_origen ?? 'Sin dato'],
    ['Destino', parvada.destino === 'cliente' ? 'Cliente' : 'Propia'],
  ]

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-titulo text-3xl font-extrabold break-words">{parvada.codigo}</h2>

      <Tarjeta titulo="Aves">
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-base text-tinta-2">Hembras hoy</dt>
            <dd className="font-titulo text-3xl font-extrabold">{numero(aves?.hembras_actuales ?? parvada.hembras_iniciales)}</dd>
            <dd className="text-base text-tinta-2">de {numero(parvada.hembras_iniciales)} iniciales</dd>
          </div>
          <div>
            <dt className="text-base text-tinta-2">Machos hoy</dt>
            <dd className="font-titulo text-3xl font-extrabold">{numero(aves?.machos_actuales ?? parvada.machos_iniciales)}</dd>
            <dd className="text-base text-tinta-2">de {numero(parvada.machos_iniciales)} iniciales</dd>
          </div>
          <div>
            <dt className="text-base text-tinta-2">Mortalidad acumulada</dt>
            <dd className="font-titulo text-xl font-semibold">
              {numero((aves?.mortalidad_hembras_acumulada ?? 0) + (aves?.mortalidad_machos_acumulada ?? 0))}
            </dd>
          </div>
          <div>
            <dt className="text-base text-tinta-2">Salidas y descartes</dt>
            <dd className="font-titulo text-xl font-semibold">{numero(aves?.salidas_acumuladas ?? 0)}</dd>
          </div>
        </dl>
        {!aves ? <p className="mt-2 text-base text-tinta-2">Con señal se calculan las aves de hoy.</p> : null}
      </Tarjeta>

      <div className="grid gap-3">
        {tieneAlgunRol(roles, ROLES_MOVIMIENTO) ? (
          <EnlaceBoton to={urlCaptura('R-07', { parvada: parvada.id, de_corral: parvada.area_id })} tamano="captura" ancho>
            <Icono nombre="cambiar" className="size-6" />
            Registrar movimiento
          </EnlaceBoton>
        ) : null}
        {tieneAlgunRol(roles, ROLES_VACUNA) ? (
          <EnlaceBoton to={urlCaptura('R-05', { parvada: parvada.id })} variante="secundario" tamano="captura" ancho>
            <Icono nombre="capturar" className="size-6" />
            Registrar vacuna
          </EnlaceBoton>
        ) : null}
      </div>

      <Tarjeta titulo="Vacunas">
        {vacunas.length === 0 ? (
          <p className="text-base text-tinta-2">Sin vacunas en el plan para esta parvada.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {[...pendientes, ...vacunas.filter((v) => v.estado === 'aplicada').slice(-4)].map((v) => (
              <li key={v.plan_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-base">
                <span>
                  <span className="font-semibold">{v.nombre}</span> · semana {v.semana_edad}
                </span>
                {v.estado === 'aplicada' ? (
                  <Insignia estado="completo" texto={`Aplicada ${fechaCorta(v.fecha_aplicada)}`} />
                ) : v.estado === 'vencida' ? (
                  <Insignia estado="alerta" texto={`Vencida · ${fechaCorta(v.fecha_programada)}`} />
                ) : (
                  <Insignia estado="pendiente" texto={v.estado === 'hoy' ? 'Hoy' : fechaCorta(v.fecha_programada)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="Movimientos">
        {movimientos.length === 0 ? (
          <p className="text-base text-tinta-2">Sin traslados, salidas ni descartes registrados.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {movimientos.map((m) => (
              <li key={m.id} className="flex flex-col py-2 text-base">
                <span className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">
                    {NOMBRE_MOVIMIENTO[m.tipo ?? ''] ?? m.tipo} · {numero(m.aves)} aves
                  </span>
                  <span className="text-tinta-2">{fechaCorta(m.fecha)}</span>
                </span>
                <span className="text-tinta-2">
                  {m.tipo === 'traslado' || m.tipo === 'sexado'
                    ? `De ${areas.get(m.de_area_id ?? '') ?? 'otro corral'} a ${areas.get(m.a_area_id ?? '') ?? 'otro corral'}`
                    : m.tipo === 'salida_cliente'
                      ? (m.cliente_granja ?? 'Cliente')
                      : `De ${areas.get(m.de_area_id ?? '') ?? 'su corral'}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="Datos">
        <dl className="flex flex-col divide-y divide-costal">
          {datos.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 py-2 text-base">
              <dt className="text-tinta-2">{etiqueta}</dt>
              <dd className="font-semibold">{valor}</dd>
            </div>
          ))}
        </dl>
        {tieneAlgunRol(roles, ROLES_PARVADA) ? (
          <EnlaceBoton to={`/centros/parvadas/${parvada.id}/editar`} variante="secundario" ancho className="mt-3">
            <Icono nombre="capturar" className="size-5" />
            Editar datos
          </EnlaceBoton>
        ) : null}
      </Tarjeta>
      <div>{volver}</div>
    </div>
  )
}
