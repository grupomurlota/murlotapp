import { EnlaceBoton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono, type NombreIcono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import type { DiasAlimento, Existencia, MovimientoInventario } from '../../lib/offline/operacion'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { urlCaptura } from './captura/logica'
import { tocaContar } from './operacion/conteo'
import { cuentaDeAlimento, diasDeAlimento, semaforoDias } from './operacion/alimento'
import { Cifra } from './operacion/Cifra'
import { NOMBRE_MOVIMIENTO, numero, numero1 } from './operacion/formato'
import { ListaCorta } from './operacion/ListaCorta'
import { fechaCorta, unir } from './operacion/textos'
import { useOperacionActiva } from './operacion/useOperacionActiva'
import { ROLES_INVENTARIO } from './permisosCentros'
import { useCapturasDelDia } from './useCapturasDelDia'

/** Lo que no es alimento ni ingrediente, y lo que no está en la lista de productos, va en «Otros». */
const GRUPOS = ['Alimento', 'Ingredientes', 'Otros'] as const
const grupoDe = (e: Existencia): (typeof GRUPOS)[number] =>
  e.categoria === 'alimento' ? 'Alimento' : e.categoria === 'ingrediente' ? 'Ingredientes' : 'Otros'

type TipoMovimiento = 'conteo' | 'entrada' | 'salida'
const BOTONES: Record<TipoMovimiento, { texto: string; icono: NombreIcono }> = {
  conteo: { texto: 'Hacer conteo', icono: 'inventario' },
  entrada: { texto: 'Registrar entrada', icono: 'sumar' },
  salida: { texto: 'Registrar salida o consumo', icono: 'restar' },
}

const urlMovimiento = (tipo: TipoMovimiento) => (tipo === 'conteo' ? '/centros/inventario/conteo' : urlCaptura('R-08', { tipo_movimiento: tipo }))

/**
 * Inventario del centro (RF-CEN-10): días de alimento, existencias por producto y movimientos
 * recientes. Entradas y salidas abren la captura de R-08 con el tipo ya elegido; el conteo, su propia pantalla.
 */
export function PaginaInventario() {
  const { centro, catalogo, aviso, avisoOperacion, operacion, hoy } = useOperacionActiva()
  const { roles } = useSesion()
  const locales = useCapturasDelDia(centro?.id ?? null, hoy)
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (avisoOperacion || !operacion) return <>{avisoOperacion}</>
  const registra = tieneAlgunRol(roles, ROLES_INVENTARIO)
  const existencias = [...operacion.existencias].sort((a, b) => a.producto.localeCompare(b.producto, 'es-MX'))
  const movimientos = operacion.inventario.slice(0, 15)

  if (existencias.length === 0 && movimientos.length === 0) {
    return (
      <EstadoVacio
        vacia
        nota="Aún no hay inventario"
        detalle={registra ? 'Empieza con un conteo de lo que hay en la bodega.' : 'Lo registran el responsable del centro, campo y logística.'}
        accion={
          registra ? (
            <EnlaceBoton to={urlMovimiento('conteo')} tamano="captura">
              <Icono nombre="inventario" className="size-6" />
              Hacer conteo
            </EnlaceBoton>
          ) : undefined
        }
      />
    )
  }

  // El día de conteo del centro es lo que toca, hasta que haya uno de hoy, aunque siga en el celular.
  const tocaConteo = locales !== null && tocaContar(catalogo.centro ?? centro, hoy, operacion.inventario, locales.map((l) => l.captura))
  const orden: TipoMovimiento[] = tocaConteo ? ['conteo', 'entrada', 'salida'] : ['entrada', 'salida', 'conteo']

  return (
    <div className="flex flex-col gap-8">
      <Alimento dias={operacion.diasAlimento} existencias={existencias} registra={registra} />

      {registra ? (
        <div className="grid gap-3">
          {tocaConteo ? <p className="text-lg font-bold">Hoy toca contar la bodega.</p> : null}
          {orden.map((tipo, i) => (
            <EnlaceBoton key={tipo} to={urlMovimiento(tipo)} variante={i === 0 ? 'primario' : 'secundario'} tamano="captura" ancho>
              <Icono nombre={BOTONES[tipo].icono} className="size-6" />
              {BOTONES[tipo].texto}
            </EnlaceBoton>
          ))}
        </div>
      ) : null}

      <Seccion titulo="Existencias" detalle="Último conteo, más entradas y menos salidas. No descuenta el alimento servido a las aves.">
        <div className="flex flex-col gap-6">
          {GRUPOS.map((grupo) => {
            const suyas = existencias.filter((e) => grupoDe(e) === grupo)
            return suyas.length === 0 ? null : (
              <section key={grupo} aria-labelledby={`existencias-${grupo}`} className="flex flex-col gap-1">
                <h3 id={`existencias-${grupo}`} className="text-xl">
                  {grupo}
                </h3>
                <ListaFilas>
                  {suyas.map((e) => (
                    <FilaExistencia key={`${e.producto_clave}|${e.unidad_base}`} existencia={e} />
                  ))}
                </ListaFilas>
              </section>
            )
          })}
        </div>
      </Seccion>

      <Seccion titulo="Movimientos recientes">
        {movimientos.length === 0 ? (
          <p className="text-base text-tinta-2">Sin movimientos en las últimas semanas.</p>
        ) : (
          <ListaCorta nombre="movimientos" filas={movimientos.map((m) => <FilaMovimiento key={m.id} movimiento={m} />)} />
        )}
      </Seccion>
    </div>
  )
}

/** Para cuántos días alcanza el alimento y de dónde sale la cuenta. */
function Alimento({ dias, existencias, registra }: { dias: DiasAlimento | null; existencias: Existencia[]; registra: boolean }) {
  const quedan = diasDeAlimento(dias?.existencia_kg, dias?.consumo_diario_kg)
  const semaforo = semaforoDias(quedan)
  const cuenta = cuentaDeAlimento(existencias, dias?.existencia_kg)
  // Con ingredientes en bodega y nada hecho, lo más probable es que el alimento se prepare en el centro.
  const faltaAnotar = registra && !((dias?.existencia_kg ?? 0) > 0) && existencias.some((e) => e.categoria === 'ingrediente' && e.existencia > 0)
  return (
    <section aria-labelledby="titulo-dias" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="titulo-dias" className="flex flex-wrap items-baseline gap-x-2 text-xl">
          {quedan === null ? (
            'Días de alimento'
          ) : (
            <>
              <span className="text-5xl leading-none">{quedan}</span> {quedan === 1 ? 'día de alimento' : 'días de alimento'}
            </>
          )}
        </h2>
        <Insignia estado={semaforo.estado} texto={semaforo.palabra} />
      </div>
      {!dias ? (
        <p className="text-base text-tinta-2">Haz un conteo de alimento para calcularlos.</p>
      ) : (
        <>
          {cuenta ? (
            <dl className="text-base">
              <Renglon etiqueta="En existencias" valor={`${numero(cuenta.enExistencias)} kg`} />
              <Renglon etiqueta={dias.ultimo_conteo ? `Servido desde el conteo del ${fechaCorta(dias.ultimo_conteo)}` : 'Servido a las aves'} valor={`− ${numero(cuenta.servido)} kg`} />
              <Renglon etiqueta="Quedan" valor={`${numero(cuenta.quedan)} kg`} fuerte />
            </dl>
          ) : (
            <p className="text-base">
              {/* Quien no ve las bitácoras (logística) tampoco ve lo que ya se sirvió: no se le dice que eso «queda». */}
              {`${dias.consumo_diario_kg ? 'Quedan' : 'Hay'} ${numero(dias.existencia_kg)} kg${dias.ultimo_conteo ? `, según el conteo del ${fechaCorta(dias.ultimo_conteo)}` : ''}${dias.consumo_diario_kg ? '' : ', sin descontar lo que comen las aves'}.`}
            </p>
          )}
          <p className="text-base text-tinta-2">
            {dias.consumo_diario_kg
              ? `Las aves comen ${numero(dias.consumo_diario_kg)} kg al día, según las bitácoras de los últimos 7 días.`
              : 'Los días se calculan con las bitácoras de los últimos 7 días y aquí no hay ninguna.'}
          </p>
        </>
      )}
      {faltaAnotar ? <p className="text-lg font-bold">Anota como entrada el alimento que prepares.</p> : null}
    </section>
  )
}

function Renglon({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    // Con letra grande la cifra baja de renglón (a la derecha) antes que salirse de la pantalla.
    <div className={`flex flex-wrap items-baseline justify-between gap-x-4 py-1.5 ${fuerte ? 'border-t-2 border-noche font-bold' : ''}`}>
      <dt className={`min-w-0 flex-[1_1_8ch] ${fuerte ? '' : 'text-tinta-2'}`}>{etiqueta}</dt>
      <dd className={`ml-auto shrink-0 tabular-nums ${fuerte ? 'font-titulo text-xl font-extrabold text-noche' : ''}`}>{valor}</dd>
    </div>
  )
}

function FilaExistencia({ existencia: e }: { existencia: Existencia }) {
  const negativa = e.existencia < 0
  return (
    <FilaLista
      tono={negativa ? 'error' : 'normal'}
      icono={negativa ? 'alertas' : undefined}
      titulo={e.producto}
      detalle={e.ultimo_conteo_fecha ? `Contado el ${fechaCorta(e.ultimo_conteo_fecha)}` : 'Sin conteo todavía'}
      masDetalle={negativa ? 'Salió más de lo que había. Revisa con un conteo.' : undefined}
      valor={<Cifra numero={numero1(e.existencia).replace('-', '−')} unidad={e.unidad_base} />}
    />
  )
}

function FilaMovimiento({ movimiento: m }: { movimiento: MovimientoInventario }) {
  // Un conteo es lo que hay; lo demás suma o resta.
  const signo = m.cantidad_base === null || m.tipo === 'conteo' ? '' : m.tipo === 'entrada' ? '+' : '−'
  return (
    <FilaLista
      titulo={m.producto}
      detalle={unir(NOMBRE_MOVIMIENTO[m.tipo] ?? m.tipo, fechaCorta(m.fecha))}
      valor={<Cifra numero={`${signo}${numero1(m.cantidad_base)}`} unidad={m.unidad_base} />}
    />
  )
}
