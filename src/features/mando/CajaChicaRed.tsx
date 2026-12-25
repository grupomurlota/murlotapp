import { useEffect, useState } from 'react'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { NOMBRE_CATEGORIA, pesos } from '../centros/operacion/categoriasCaja'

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
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-x-10 gap-y-6">
          {conMovimientos.map((c) => (
            <div key={c.id} className="flex min-w-0 flex-col gap-1">
              <h3 className="text-xl">{c.nombre}</h3>
              <ListaFilas>
                {[...new Set(c.gastos.map((m) => m.categoria))]
                  .map((categoria) => ({ categoria, monto: sumar(c.gastos.filter((m) => m.categoria === categoria)) }))
                  .sort((a, b) => b.monto - a.monto)
                  .map(({ categoria, monto }) => (
                    <FilaLista key={categoria} titulo={NOMBRE_CATEGORIA[categoria] ?? categoria} valor={pesos.format(monto)} />
                  ))}
                <FilaLista titulo="Total de gastos" valor={pesos.format(sumar(c.gastos))} />
                {c.ingresos.length > 0 ? <FilaLista titulo="Entró a la caja" valor={pesos.format(sumar(c.ingresos))} /> : null}
              </ListaFilas>
            </div>
          ))}
        </div>
      ) : null}
    </Seccion>
  )
}
