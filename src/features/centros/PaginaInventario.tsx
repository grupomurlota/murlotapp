import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { fechaCorta } from '../../lib/dominio/fechas'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { urlCaptura } from './captura/logica'
import { NOMBRE_MOVIMIENTO, numero, numero1 } from './operacion/formato'
import { diasDeAlimento, semaforoDias } from './operacion/alimento'
import { useOperacionActiva } from './operacion/useOperacionActiva'

/** Quién registra movimientos de inventario (roles_captura de R-08). */
const ROLES_INVENTARIO = ['responsable_centro', 'campo', 'logistica'] as const

/**
 * Inventario del centro (RF-CEN-10): días de alimento, existencias por producto y movimientos
 * recientes. Los botones abren la captura de R-08 con el tipo de movimiento ya elegido.
 */
export function PaginaInventario() {
  const { catalogo, aviso, operacion } = useOperacionActiva()
  const { roles } = useSesion()
  if (aviso || !catalogo) return <>{aviso}</>
  if (operacion?.sincronizadoEn === null) {
    return <EstadoVacio nota="Necesitas señal la primera vez" detalle="Abre esta pantalla con señal para guardar el inventario en tu celular." />
  }
  const registra = tieneAlgunRol(roles, ROLES_INVENTARIO)
  const dias = operacion?.diasAlimento ?? null
  const quedan = diasDeAlimento(dias?.existencia_kg, dias?.consumo_diario_kg)
  const semaforo = semaforoDias(quedan)
  const existencias = [...(operacion?.existencias ?? [])].sort((a, b) => a.producto.localeCompare(b.producto, 'es-MX'))
  const movimientos = (operacion?.inventario ?? []).slice(0, 15)

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="titulo-dias" className="rounded-2xl bg-pulpa p-4">
        <h2 id="titulo-dias" className="font-titulo text-xl font-semibold">
          Días de alimento
        </h2>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <p className="font-titulo text-5xl font-extrabold">{quedan === null ? '—' : quedan}</p>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-semibold ${semaforo.clases}`}>
            <Icono nombre={semaforo.icono} className="size-5" />
            {semaforo.palabra}
          </span>
        </div>
        <p className="mt-2 text-base text-tinta-2">
          {dias
            ? `Quedan ${numero1(dias.existencia_kg)} kg; las aves comen ${numero1(dias.consumo_diario_kg)} kg al día (promedio de las bitácoras de 7 días).`
            : 'Registra un conteo de alimento para calcularlos.'}
        </p>
        {dias?.ultimo_conteo ? <p className="text-base text-tinta-2">Último conteo: {fechaCorta(dias.ultimo_conteo)}.</p> : null}
      </section>

      {registra ? (
        <div className="grid gap-3">
          <EnlaceBoton to={urlCaptura('R-08', { tipo_movimiento: 'entrada' })} tamano="captura" ancho>
            <Icono nombre="sumar" className="size-6" />
            Registrar entrada
          </EnlaceBoton>
          <EnlaceBoton to={urlCaptura('R-08', { tipo_movimiento: 'salida' })} variante="secundario" tamano="captura" ancho>
            <Icono nombre="restar" className="size-6" />
            Registrar salida o consumo
          </EnlaceBoton>
          <EnlaceBoton to={urlCaptura('R-08', { tipo_movimiento: 'conteo' })} variante="secundario" tamano="captura" ancho>
            <Icono nombre="inventario" className="size-6" />
            Conteo del lunes
          </EnlaceBoton>
        </div>
      ) : null}

      <Tarjeta titulo="Existencias">
        {existencias.length === 0 ? (
          <p className="text-base text-tinta-2">Aún no hay movimientos de inventario.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {existencias.map((e) => (
              <li key={e.producto_clave} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-base">
                <span>
                  <span className="font-semibold">{e.producto}</span>
                  {e.ultimo_conteo_fecha ? <span className="text-tinta-2"> · conteo {fechaCorta(e.ultimo_conteo_fecha)}</span> : null}
                </span>
                <span className={`font-titulo text-lg font-semibold ${e.existencia < 0 ? 'text-granate' : ''}`}>
                  {numero1(e.existencia)} {e.unidad_base}
                  {e.existencia < 0 ? ' (revisa)' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="Movimientos recientes">
        {movimientos.length === 0 ? (
          <p className="text-base text-tinta-2">Sin movimientos en las últimas semanas.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-costal">
            {movimientos.map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2 text-base">
                <span>
                  <span className="font-semibold">{NOMBRE_MOVIMIENTO[m.tipo] ?? m.tipo}</span> · {m.producto}
                </span>
                <span className="text-tinta-2">
                  {numero(m.cantidad_base)} {m.unidad_base} · {fechaCorta(m.fecha)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
    </div>
  )
}
