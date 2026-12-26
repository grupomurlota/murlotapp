import { useCallback, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { FotoEvidencia } from '../../components/FotoEvidencia'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { BUCKET_PORTAL } from '../../lib/dominio/casos'
import { fechaConAnio, fechaLarga } from '../../lib/dominio/fechas'
import { frecuenciaEnPalabras, lugarEnPalabras, resumenLineas, type EstadoPedido, type FrecuenciaPedido, type LineaEntrega, type LugarOrigen } from '../../lib/dominio/pedidos'
import { cantidadConUnidad } from '../../lib/dominio/solicitudes'
import { t } from '../../lib/idioma/idioma'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { usePortal } from './contextoPortal'
import { ErrorPedido } from './ErrorPedido'
import { pedirPortal, usePedidoPortal } from './usePedidoPortal'

interface PedidoPortal {
  id: string
  folio: string
  nombre: string
  frecuencia: FrecuenciaPedido
  dias: number[]
  inicio: string
  fin: string | null
  estado: EstadoPedido
  lugar_entrega: string | null
  indicaciones: string | null
  lineas: LineaEntrega[]
}
interface ProximaPortal {
  pedido_id: string
  nombre: string
  fecha: string
  /** La fecha que tenía antes, si cambió. */
  cambio_de: string | null
}
interface EntregaPortal {
  id: string
  pedido_id: string
  nombre: string
  fecha: string
  estado: 'entregada' | 'cancelada'
  lineas: LineaEntrega[] | null
  nota: string | null
  fotos: string[] | null
  origen: LugarOrigen[] | null
}
/** Lo que contesta `portal_mis_pedidos(p_org)`. */
export interface MisPedidosPortal {
  pedidos: PedidoPortal[]
  proximas: ProximaPortal[]
  entregas: EntregaPortal[]
}

/** Inicio de una empresa (RF-POR-10): su próxima entrega, sus pedidos y lo que ya se entregó, con su origen. */
export function MisPedidos() {
  const { organizacion } = usePortal()
  const pedir = useCallback((c: SupabaseClient) => pedirPortal<MisPedidosPortal>(c, 'portal_mis_pedidos', { p_org: organizacion.id }), [organizacion.id])
  const pedido = usePedidoPortal(pedir)
  const { datos } = pedido
  const [abierto, setAbierto] = useState<string | null>(null)
  const alternar = (id: string) => setAbierto(abierto === id ? null : id)
  const vacio = datos !== null && datos.pedidos.length === 0 && datos.entregas.length === 0

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[1.75rem]">{t('Mis pedidos')}</h1>
      <ErrorPedido que={t('sus pedidos')} pedido={pedido} />
      {pedido.cargando && !datos ? <Cargando /> : null}
      {vacio ? (
        <EstadoVacio
          vacia
          nota={t('Aún no hay pedidos')}
          detalle={t('Aquí verá los que recibe cada semana o cada mes. Si necesita algo una sola vez, haga una solicitud.')}
          accion={
            <EnlaceBoton to="/portal/solicitudes/nueva" tamano="captura">
              {t('Hacer una solicitud')}
            </EnlaceBoton>
          }
        />
      ) : null}
      {datos && !vacio ? (
        <>
          <Proximas proximas={datos.proximas} />
          <div className="flex flex-col gap-2">
            <EnlaceBoton to="/portal/incidencias/nueva?categoria=calidad" tamano="captura" ancho>
              {t('Reportar un problema')}
            </EnlaceBoton>
            <EnlaceBoton to="/portal/incidencias/nueva?categoria=administrativa" variante="enlace" tamano="captura" className="self-start">
              {t('Pedir un cambio')}
            </EnlaceBoton>
          </div>
          {datos.pedidos.length > 0 ? (
            <Seccion titulo={t('Sus pedidos')}>
              <ListaFilas>
                {datos.pedidos.map((p) => (
                  <FilaLista
                    key={p.id}
                    titulo={p.nombre}
                    detalle={frecuenciaEnPalabras(p)}
                    masDetalle={
                      <>
                        <span className="block">{resumenLineas(p.lineas)}</span>
                        {p.estado === 'pausado' ? <Insignia estado="pendiente" texto={t('En pausa')} /> : p.estado === 'terminado' ? <Insignia estado="pendiente" icono="completo" texto={t('Terminado')} /> : null}
                      </>
                    }
                    abierta={abierto === p.id}
                    alTocar={() => alternar(p.id)}
                  >
                    <Datos
                      datos={[
                        [t('Se entrega en'), p.lugar_entrega],
                        [t('Indicaciones'), p.indicaciones],
                        [t('Empezó'), p.inicio <= fechaHoyMexico() ? fechaConAnio(p.inicio) : null],
                        [t('Empieza'), p.inicio > fechaHoyMexico() ? fechaConAnio(p.inicio) : null],
                        [t('Termina'), p.fin && fechaConAnio(p.fin)],
                        [t('Folio'), p.folio],
                      ]}
                    />
                  </FilaLista>
                ))}
              </ListaFilas>
            </Seccion>
          ) : null}
          <Seccion titulo={t('Últimas entregas')}>
            {datos.entregas.length === 0 ? (
              <p className="text-lg leading-snug">{t('Aquí verá cada entrega con lo que recibió y de dónde viene.')}</p>
            ) : (
              <ListaCorta
                nombre={t('entregas')}
                filas={datos.entregas.map((e) => (
                  <FilaLista
                    key={e.id}
                    titulo={fechaConAnio(e.fecha)}
                    detalle={e.nombre}
                    masDetalle={e.estado === 'cancelada' ? <Insignia estado="pendiente" icono="cerrar" texto={t('Cancelada')} /> : resumenLineas(e.lineas ?? [])}
                    abierta={abierto === e.id}
                    alTocar={() => alternar(e.id)}
                  >
                    {/* Sus fotos se bajan al abrirla. */}
                    {abierto === e.id ? <Entrega entrega={e} /> : null}
                  </FilaLista>
                ))}
              />
            )}
          </Seccion>
        </>
      ) : null}
    </div>
  )
}

function Proximas({ proximas: [primera, ...demas] }: { proximas: ProximaPortal[] }) {
  const hoy = fechaHoyMexico()
  const cambio = (p: ProximaPortal) => (p.cambio_de ? t('Cambió de fecha: era el {fecha}.', { fecha: fechaLarga(p.cambio_de) }) : null)
  return (
    <Seccion titulo={t('Próxima entrega')}>
      {primera ? (
        <div>
          <p className="font-titulo text-3xl leading-tight font-extrabold text-balance text-noche">
            {primera.fecha === hoy ? t('Hoy, {fecha}', { fecha: fechaLarga(primera.fecha) }) : fechaLarga(primera.fecha)}
          </p>
          <p className="mt-1 text-lg leading-snug wrap-anywhere">{primera.nombre}</p>
          {primera.cambio_de ? <p className="mt-1 text-lg leading-snug font-bold">{cambio(primera)}</p> : null}
        </div>
      ) : (
        <p className="text-lg leading-snug">{t('No hay entregas programadas por ahora.')}</p>
      )}
      {demas.length > 0 ? (
        <ListaFilas aria-label={t('Entregas que siguen')}>
          {demas.map((p) => (
            <FilaLista key={`${p.pedido_id}/${p.fecha}`} titulo={fechaLarga(p.fecha)} detalle={p.nombre} masDetalle={cambio(p)} />
          ))}
        </ListaFilas>
      ) : null}
    </Seccion>
  )
}

function Entrega({ entrega: e }: { entrega: EntregaPortal }) {
  const lineas = e.lineas ?? []
  const origen = e.origen ?? []
  const fotos = e.fotos ?? []
  return (
    <div className="flex flex-col gap-4">
      {e.estado === 'entregada' ? <Datos datos={lineas.map((l) => [l.nombre, cantidadConUnidad(l.cantidad, l.unidad)])} /> : <p className="text-lg leading-snug">{t('Esta entrega se canceló.')}</p>}
      {e.nota ? <p className="text-lg leading-snug wrap-anywhere whitespace-pre-line">{e.nota}</p> : null}
      {origen.length > 0 ? (
        <div>
          <h3 className="text-xl">{t('De dónde viene este huevo')}</h3>
          <ul className="mt-1 list-disc pl-6 text-lg leading-snug">
            {origen.map((o) => (
              <li key={lugarEnPalabras(o)} className="wrap-anywhere">
                {lugarEnPalabras(o)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {fotos.map((ruta, i) => (
        <FotoEvidencia key={ruta} ruta={ruta} bucket={BUCKET_PORTAL} alt={t('Foto {n} de la entrega del {fecha}', { n: i + 1, fecha: fechaConAnio(e.fecha) })} cargar />
      ))}
    </div>
  )
}

function Datos({ datos }: { datos: [etiqueta: string, valor: string | null][] }) {
  return (
    <dl>
      {datos.map(([etiqueta, valor]) =>
        valor ? (
          <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 border-t-2 border-linea py-2.5 text-lg leading-snug">
            <dt className="text-tinta-2">{etiqueta}</dt>
            {/* Con letra grande el dato baja de renglón en lugar de partirse letra por letra. */}
            <dd className="max-w-full grow basis-[min-content] text-right font-bold break-words text-balance">{valor}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}
