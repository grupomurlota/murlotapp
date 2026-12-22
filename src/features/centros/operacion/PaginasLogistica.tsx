import { EnlaceBoton } from '../../../components/Boton'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { Icono } from '../../../components/Icono'
import { Insignia } from '../../../components/Insignia'
import { Tarjeta } from '../../../components/Tarjeta'
import { fechaCorta } from '../../../lib/dominio/fechas'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { urlCaptura } from '../captura/logica'
import { numero, numero1 } from './formato'
import { useOperacionActiva } from './useOperacionActiva'

/** Quién captura vehículos, entregas y acopio (roles_captura de R-14, R-15 y R-16). */
const ROLES_LOGISTICA = ['logistica'] as const

function SinSenal() {
  return <EstadoVacio nota="Necesitas señal la primera vez" detalle="Abre esta pantalla con señal para guardar los datos en tu celular." />
}

/** Vehículos del centro con su último kilometraje y las salidas recientes (RF-CEN-12). */
export function PaginaVehiculos() {
  const { catalogo, aviso, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (operacion?.sincronizadoEn === null) return <SinSenal />
  const registra = tieneAlgunRol(roles, ROLES_LOGISTICA)
  const vehiculos = (operacion?.vehiculos ?? []).filter((v) => v.activo)
  const km = new Map((operacion?.ultimoKm ?? []).map((k) => [k.vehiculo.trim().toLowerCase(), k]))
  const salidas = (operacion?.salidas ?? []).slice(0, 20)
  if (vehiculos.length === 0 && salidas.length === 0) return <EstadoVacio nota="Este centro no tiene vehículos registrados" />

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {vehiculos.map((v) => {
          const ultimo = km.get(v.nombre.trim().toLowerCase())
          const abierta = salidas.find((s) => s.vehiculo?.trim().toLowerCase() === v.nombre.trim().toLowerCase() && s.km_final === null)
          return (
            <li key={v.id}>
              <Tarjeta>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-titulo text-xl font-semibold">{v.nombre}</h2>
                    <p className="text-base text-tinta-2">{v.placas ?? 'Sin placas'}</p>
                  </div>
                  {abierta ? <Insignia estado="pendiente" texto="En ruta" /> : null}
                </div>
                <p className="mt-2 text-base">
                  Último kilometraje: <span className="font-titulo text-lg font-semibold">{ultimo ? `${numero(ultimo.km)} km` : 'Sin registro'}</span>
                  {ultimo ? <span className="text-tinta-2"> · {fechaCorta(ultimo.fecha)}</span> : null}
                </p>
                {registra ? (
                  <EnlaceBoton
                    to={urlCaptura('R-14', { vehiculo: v.nombre, ...(abierta ? {} : { km_inicial: ultimo ? String(ultimo.km) : undefined }) })}
                    variante="secundario"
                    tamano="captura"
                    ancho
                    className="mt-3"
                  >
                    <Icono nombre="capturar" className="size-5" />
                    Registrar salida de {v.nombre}
                  </EnlaceBoton>
                ) : null}
              </Tarjeta>
            </li>
          )
        })}
      </ul>
      <Tarjeta titulo="Salidas recientes">
        {salidas.length === 0 ? (
          <p className="text-base text-tinta-2">Sin salidas registradas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {salidas.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2 text-base">
                <span>
                  <span className="font-semibold">{s.vehiculo ?? 'Vehículo'}</span> · {s.destino ?? 'Sin destino'}
                </span>
                <span className="text-tinta-2">
                  {s.km_recorridos !== null ? `${numero(s.km_recorridos)} km` : 'Sin regreso'} · {fechaCorta(s.fecha)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  )
}

/** Entregas a clientes, CEDIS u otros centros (RF-CEN-12). */
export function PaginaEntregas() {
  const { catalogo, aviso, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (operacion?.sincronizadoEn === null) return <SinSenal />
  const registra = tieneAlgunRol(roles, ROLES_LOGISTICA)
  const entregas = (operacion?.entregas ?? []).slice(0, 30)
  return (
    <div className="flex flex-col gap-4">
      {registra ? (
        <EnlaceBoton to={urlCaptura('R-15')} tamano="captura" ancho>
          <Icono nombre="sumar" className="size-6" />
          Registrar entrega
        </EnlaceBoton>
      ) : null}
      <Tarjeta titulo="Entregas recientes">
        {entregas.length === 0 ? (
          <p className="text-base text-tinta-2">Sin entregas registradas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {entregas.map((e) => (
              <li key={e.id} className="flex flex-col gap-1 py-2 text-base">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{e.destino ?? 'Sin destino'}</span>
                  <span className="text-tinta-2">{fechaCorta(e.fecha)}</span>
                </div>
                <span className="text-tinta-2">
                  {e.productos ?? ''} · recibió {e.recibio ?? 'sin dato'}
                </span>
                {e.incidencias ? <Insignia estado="alerta" texto={`Incidencia: ${e.incidencias}`} /> : null}
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  )
}

/** Recepciones de acopio por productor, con su % de merma (RF-CEN-13). */
export function PaginaAcopio() {
  const { catalogo, aviso, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (operacion?.sincronizadoEn === null) return <SinSenal />
  const registra = tieneAlgunRol(roles, ROLES_LOGISTICA)
  const recepciones = operacion?.acopio ?? []
  const porProductor = new Map<string, { piezas: number; merma: number; ultima: string; veces: number }>()
  for (const r of recepciones) {
    const clave = r.productor ?? 'Sin productor'
    const p = porProductor.get(clave) ?? { piezas: 0, merma: 0, ultima: r.fecha, veces: 0 }
    p.piezas += r.total_piezas ?? 0
    p.merma += r.merma ?? 0
    p.veces += 1
    if (r.fecha > p.ultima) p.ultima = r.fecha
    porProductor.set(clave, p)
  }
  const productores = [...porProductor.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es-MX'))
  return (
    <div className="flex flex-col gap-4">
      {registra ? (
        <EnlaceBoton to={urlCaptura('R-16')} tamano="captura" ancho>
          <Icono nombre="sumar" className="size-6" />
          Registrar recepción
        </EnlaceBoton>
      ) : null}
      <Tarjeta titulo="Por productor (últimas semanas)">
        {productores.length === 0 ? (
          <p className="text-base text-tinta-2">Sin recepciones registradas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {productores.map(([nombre, p]) => {
              const pct = p.piezas > 0 ? (p.merma / p.piezas) * 100 : null
              return (
                <li key={nombre} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-base">
                  <span>
                    <span className="font-semibold">{nombre}</span>
                    <span className="text-tinta-2">
                      {' '}
                      · {p.veces} {p.veces === 1 ? 'entrega' : 'entregas'} · {numero(p.piezas)} piezas
                    </span>
                  </span>
                  <span className="font-titulo text-lg font-semibold">{numero1(pct)} % merma</span>
                </li>
              )
            })}
          </ul>
        )}
      </Tarjeta>
      <Tarjeta titulo="Recepciones recientes">
        <ul className="flex flex-col divide-y divide-costal">
          {recepciones.slice(0, 15).map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2 text-base">
              <span>
                <span className="font-semibold">{r.productor ?? 'Sin productor'}</span> · {numero(r.total_piezas)} piezas
              </span>
              <span className="text-tinta-2">
                {numero1(r.porcentaje_merma)} % merma · {fechaCorta(r.fecha)}
              </span>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  )
}
