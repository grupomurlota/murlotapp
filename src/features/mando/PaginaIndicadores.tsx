import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { useEffect, useId, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { fechaCorta, sumarDiasFecha } from '../../lib/dominio/fechas'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useDatosMando } from './useDatosMando'

interface FilaIndicador {
  centro_id: string
  fecha: string
  aves: number | null
  mortalidad: number | null
  porcentaje_postura: number | null
  alimento_kg: number | null
}

const DIAS = 14
const n = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })

/** Suma por centro y día (mortalidad sobre aves presentes de todas sus parvadas; postura promedio). */
function resumirDia(filas: readonly FilaIndicador[]) {
  const aves = filas.reduce((s, f) => s + (Number(f.aves) || 0), 0)
  const muertas = filas.reduce((s, f) => s + (Number(f.mortalidad) || 0), 0)
  const posturas = filas.map((f) => f.porcentaje_postura).filter((x): x is number => x !== null && x !== undefined).map(Number)
  const alimento = filas.reduce((s, f) => s + (Number(f.alimento_kg) || 0), 0)
  return {
    aves,
    mortalidad: aves > 0 ? Math.round((10000 * muertas) / aves) / 100 : null,
    postura: posturas.length ? Math.round((10 * posturas.reduce((a, b) => a + b, 0)) / posturas.length) / 10 : null,
    alimento: filas.length ? alimento : null,
  }
}

/**
 * Mando → Indicadores (RF-MAN-03): los últimos 14 días de cada centro, con cumplimiento de rutinas,
 * aves, mortalidad, postura y alimento. Fuente: las bitácoras R-01 y R-02 capturadas en los centros.
 */
export function PaginaIndicadores() {
  const { carga, recargar } = useDatosMando()
  const { cliente } = useSesion()
  const [filas, setFilas] = useState<FilaIndicador[] | null | 'error'>(null)
  const [centroElegido, setCentroElegido] = useState<string | null>(null)
  const base = useId()

  useEffect(() => {
    if (!cliente) return
    let activo = true
    const desde = sumarDiasFecha(fechaHoyMexico(), -(DIAS - 1))
    leerTodo<FilaIndicador>((de, a) =>
      cliente
        .from('v_indicadores_parvada_dia')
        .select('centro_id, fecha, aves, mortalidad, porcentaje_postura, alimento_kg')
        .gte('fecha', desde)
        .order('parvada_id')
        .order('fecha')
        .order('codigo')
        .range(de, a),
    ).then(
      (todas) => {
        if (activo) setFilas(todas.map((f) => ({ ...f, fecha: String(f.fecha).slice(0, 10) })))
      },
      () => {
        if (activo) setFilas('error')
      },
    )
    return () => {
      activo = false
    }
  }, [cliente])

  if (carga.estado === 'cargando' || filas === null) return <Cargando texto="Cargando indicadores…" />
  if (carga.estado === 'error' || filas === 'error') {
    return (
      <EstadoVacio
        nota="No se pudieron cargar los indicadores"
        detalle="Revisa tu conexión e inténtalo de nuevo."
        accion={
          <Boton onClick={() => window.location.reload()}>
            <Icono nombre="cambiar" className="size-5" />
            Reintentar
          </Boton>
        }
      />
    )
  }
  const { datos } = carga
  if (datos.centros.length === 0) return <EstadoVacio nota="No tienes centros a la vista" />
  const centroId = centroElegido ?? datos.centros[0]!.centro.id
  const resumen = datos.centros.find((c) => c.centro.id === centroId) ?? datos.centros[0]!
  const dias = resumen.dias.slice(-DIAS).reverse()
  // Quien captura en un centro ve sus bitácoras aunque su rol no incluya el cumplimiento.
  const hayTabla = resumen.veRutinas || filas.some((f) => f.centro_id === centroId)

  return (
    <div className="flex flex-col gap-6">
      {datos.centros.length > 1 ? (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Centro</legend>
          {datos.centros.map((c) => (
            <label
              key={c.centro.id}
              className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 px-4 text-base font-semibold ${c.centro.id === centroId ? 'border-boton bg-boton text-white' : 'border-tinta-2 bg-white'}`}
            >
              <input
                type="radio"
                name={`${base}-centro`}
                className="sr-only"
                checked={c.centro.id === centroId}
                onChange={() => setCentroElegido(c.centro.id)}
              />
              {c.centro.id === centroId ? <Icono nombre="completo" className="size-5" /> : null}
              {c.centro.nombre}
            </label>
          ))}
        </fieldset>
      ) : null}
      {resumen.veRutinas ? null : (
        <p className="rounded-xl bg-pulpa p-4 text-base">Tu rol no incluye ver el cumplimiento de rutinas de {resumen.centro.nombre}.</p>
      )}
      <div className="overflow-x-auto rounded-2xl bg-pulpa p-4" hidden={!hayTabla}>
        <table className="w-full min-w-[40rem] border-collapse text-left text-base">
          <caption className="mb-3 text-left font-titulo text-xl font-semibold">
            {resumen.centro.nombre}: últimos {DIAS} días
          </caption>
          <thead>
            <tr className="border-b-2 border-tinta-2">
              <th scope="col" className="py-2 pr-3">Día</th>
              {resumen.veRutinas ? <th scope="col" className="py-2 pr-3">Rutinas</th> : null}
              <th scope="col" className="py-2 pr-3">Aves</th>
              <th scope="col" className="py-2 pr-3">Mortalidad</th>
              <th scope="col" className="py-2 pr-3">Postura</th>
              <th scope="col" className="py-2 pr-3">Alimento</th>
            </tr>
          </thead>
          <tbody>
            {dias.map((d) => {
              const r = resumirDia(filas.filter((f) => f.centro_id === centroId && f.fecha === d.fecha))
              return (
                <tr key={d.fecha} className="border-b border-costal">
                  <th scope="row" className="py-2 pr-3 font-semibold">{fechaCorta(d.fecha)}</th>
                  {resumen.veRutinas ? (
                    <td className="py-2 pr-3">
                      {resumen.arranque === null || d.fecha < resumen.arranque ? 'Antes del arranque' : d.esperadas === 0 ? 'Sin rutinas' : `${d.hechas} de ${d.esperadas}`}
                      {d.faltantes > 0 && d.fecha < datos.hoy ? <span className="text-granate"> · faltan {d.faltantes}</span> : null}
                    </td>
                  ) : null}
                  <td className="py-2 pr-3">{r.aves ? n.format(r.aves) : '—'}</td>
                  <td className="py-2 pr-3">{r.mortalidad === null ? '—' : `${n.format(r.mortalidad)} %`}</td>
                  <td className="py-2 pr-3">{r.postura === null ? '—' : `${n.format(r.postura)} %`}</td>
                  <td className="py-2 pr-3">{r.alimento === null ? '—' : `${n.format(r.alimento)} kg`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-base text-tinta-2">
        Fuente: bitácoras de reproductoras (R-01) y de crecimiento (R-02) capturadas en el centro. La mortalidad es sobre las aves presentes ese día; la
        postura, el promedio de las parvadas en postura. «—» quiere decir que ese día no hubo captura.
      </p>
      <Boton variante="secundario" onClick={recargar} className="self-start">
        <Icono nombre="cambiar" className="size-5" />
        Actualizar
      </Boton>
    </div>
  )
}
