import { useEffect, useState } from 'react'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Seccion } from '../../components/Seccion'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { NOMBRE_CATEGORIA, pesos } from '../centros/operacion/categoriasCaja'
import { Plegable } from './Plegable'

interface Movimiento {
  id: string
  centro_id: string
  categoria: string
  tipo: string
  monto: number | string
}

interface Props {
  centros: readonly { id: string; nombre: string }[]
  hoy: string
  /** Cuando cambia, se vuelve a leer. */
  vuelta: unknown
}

/** Suma en centavos: con pesos y decimales, 0.1 + 0.2 no da 0.3. */
const sumar = (suyos: readonly Movimiento[]) => suyos.reduce((s, m) => s + Math.round(Number(m.monto) * 100), 0) / 100

/** Un renglón: no se toca, así que va más bajo que los de una lista. El total lleva la línea noche. */
function Monto({ nombre, monto, total = false }: { nombre: string; monto: number; total?: boolean }) {
  return (
    <div className={`flex flex-wrap items-baseline justify-between gap-x-3 border-t-2 py-2 ${total ? 'border-noche' : 'border-linea'}`}>
      <dt className={`text-base ${total ? 'font-bold' : ''}`}>{nombre}</dt>
      <dd className={`ml-auto font-titulo leading-tight font-extrabold text-noche tabular-nums ${total ? 'text-xl' : 'text-lg'}`}>{pesos.format(monto)}</dd>
    </div>
  )
}

/**
 * Caja chica del mes por centro y categoría. Solo se monta para Dirección y Administración, y la base lo vuelve a
 * revisar (`finanzas.movimientos_caja`). Se lee en línea: no se guarda en el celular ni va en la tabla que se descarga.
 */
export function CajaChicaRed({ centros, hoy, vuelta }: Props) {
  const { cliente } = useSesion()
  const [movimientos, setMovimientos] = useState<Movimiento[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [intento, setIntento] = useState(0)
  const desde = `${hoy.slice(0, 8)}01`
  useEffect(() => {
    if (!cliente) return
    let activo = true
    leerTodo<Movimiento>((de, a) =>
      cliente
        .schema('finanzas')
        .from('movimientos_caja')
        .select('id, centro_id, categoria, tipo, monto')
        .gte('fecha', desde)
        .lte('fecha', hoy)
        .is('archivado_en', null)
        .order('id')
        .range(de, a),
    ).then(
      (todos) => {
        if (!activo) return
        setMovimientos(todos)
        setFallo(false)
      },
      () => {
        if (activo) setFallo(true)
      },
    )
    return () => {
      activo = false
    }
  }, [cliente, desde, hoy, vuelta, intento])

  const mes = fechaConAnio(hoy).replace(/^\d+ de /, '')
  const conMovimientos = centros.flatMap((c) => {
    const suyos = (movimientos ?? []).filter((m) => m.centro_id === c.id)
    return suyos.length > 0 ? [{ ...c, gastos: suyos.filter((m) => m.tipo === 'gasto'), ingresos: suyos.filter((m) => m.tipo === 'ingreso') }] : []
  })
  return (
    <Seccion titulo="Caja chica del mes" detalle={`${mes.replace(/^./, (l) => l.toUpperCase())}, hasta hoy. Solo la ven Dirección y Administración.`}>
      {fallo ? (
        <Aviso
          tipo="error"
          titulo={movimientos ? 'No se pudo actualizar la caja chica' : 'No se pudo leer la caja chica'}
          accion={
            <Boton variante="enlace" onClick={() => setIntento((x) => x + 1)}>
              Volver a intentar
            </Boton>
          }
        >
          {movimientos ? 'Lo que ves es de antes.' : 'Revisa tu conexión e inténtalo de nuevo.'}
        </Aviso>
      ) : null}
      {movimientos === null && !fallo ? <p className="text-base text-tinta-2">Leyendo la caja chica…</p> : null}
      {movimientos !== null && conMovimientos.length === 0 ? <p className="text-base text-tinta-2">Sin movimientos este mes.</p> : null}
      {conMovimientos.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-x-10 lg:gap-y-4">
          {conMovimientos.map((c) => (
            <Plegable key={c.id} nivel={3} titulo={c.nombre} resumen={`Gastos ${pesos.format(sumar(c.gastos))}`}>
              <dl>
                {[...new Set(c.gastos.map((m) => m.categoria))]
                  .map((categoria) => ({ categoria, monto: sumar(c.gastos.filter((m) => m.categoria === categoria)) }))
                  .sort((a, b) => b.monto - a.monto)
                  .map(({ categoria, monto }) => (
                    <Monto key={categoria} nombre={NOMBRE_CATEGORIA[categoria] ?? categoria} monto={monto} />
                  ))}
                <Monto nombre="Total de gastos" monto={sumar(c.gastos)} total />
                {c.ingresos.length > 0 ? <Monto nombre="Entró a la caja" monto={sumar(c.ingresos)} /> : null}
              </dl>
            </Plegable>
          ))}
        </div>
      ) : null}
    </Seccion>
  )
}
