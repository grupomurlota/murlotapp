import { useCallback, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { sumarDiasFecha } from '../../lib/dominio/fechas'
import { esNueva } from '../../lib/routines/cambiosPlantilla'
import type { Campo } from '../../lib/routines/tipos'
import { nombreCentro } from '../../lib/nombreCentro'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { leerTodo } from '../../../supabase/functions/_shared/paginas'
import { ErrorCarga } from './Avisos'
import { useCarga } from './useCarga'
import { diaYMes, type CentroDeRutina } from './usePlantillas'

interface Captura {
  id: string
  centro_id: string
  plantilla_id: string
  fecha: string
  datos: Record<string, unknown>
}

const DIAS = 30

function enPalabras(valor: unknown, c: Campo): string {
  if (valor === true) return 'Sí'
  if (valor === false) return 'No'
  if (c.tipo === 'opcion') return c.opciones?.find((o) => o.valor === valor)?.etiqueta ?? String(valor)
  return [String(valor), c.unidad].filter(Boolean).join(' ')
}

/** Lo que contestaron en las preguntas nuevas, por pregunta. Cada quien ve las capturas que ya podía ver. */
export function RespuestasNuevas({ cliente, versiones, centros }: { cliente: SupabaseClient; versiones: readonly PlantillaRutinaFila[]; centros: readonly CentroDeRutina[] }) {
  const [dias, setDias] = useState(DIAS)
  const codigo = versiones[0]!.codigo
  const cargar = useCallback(
    () =>
      leerTodo<Captura>((de, a) =>
        cliente
          .from('v_capturas_rutina')
          .select('id, centro_id, plantilla_id, fecha, datos')
          .eq('codigo', codigo)
          .gt('fecha', sumarDiasFecha(fechaHoyMexico(), -dias))
          .order('fecha', { ascending: false })
          .order('id')
          .range(de, a),
      ),
    [cliente, codigo, dias],
  )
  const { datos, cargando, error, recargar } = useCarga(cargar)
  if (error) return <ErrorCarga mensaje={error} ocupado={cargando} alReintentar={recargar} />
  if (!datos) return <Cargando texto="Cargando respuestas…" />

  /**
   * La pregunta como estaba en la versión de esa captura. Si ahí no existía, se juntó con la de otro celular que tenía
   * una versión más nueva: se toma de la siguiente que la tenga.
   */
  const preguntaDe = (x: Captura, id: string): Campo => {
    const suya = versiones.findIndex((v) => v.id === x.plantilla_id)
    const campos = [...versiones.slice(suya), ...versiones.slice(0, suya)].flatMap((v) => (v.campos as unknown as Campo[]).filter((c) => c.id === id))
    return campos.find((c) => !c.opciones || c.opciones.some((o) => o.valor === x.datos[id])) ?? campos[0]!
  }
  // Una lista por pregunta y por cada forma en que se ha preguntado, de la más nueva a la más vieja.
  const grupos = new Map<string, { etiqueta: string; respuestas: { x: Captura; texto: string }[] }>()
  for (const id of new Set(versiones.flatMap((v) => v.campos.map((c) => c.id)).filter(esNueva))) {
    for (const x of datos) {
      const valor = x.datos[id]
      if (valor === undefined || valor === null || valor === '') continue
      const c = preguntaDe(x, id)
      const llave = `${id} ${c.etiqueta}`
      if (!grupos.has(llave)) grupos.set(llave, { etiqueta: c.etiqueta, respuestas: [] })
      grupos.get(llave)!.respuestas.push({ x, texto: enPalabras(valor, c) })
    }
  }
  const nombre = (id: string) => nombreCentro(centros.find((c) => c.id === id)?.nombre ?? 'Otro centro')
  return (
    <div className="flex flex-col gap-5">
      <p className="text-base text-tinta-2">Últimos {dias} días.</p>
      {grupos.size === 0 ? <p className="text-lg">Todavía no hay respuestas.</p> : null}
      {[...grupos].map(([llave, { etiqueta, respuestas }]) => (
        <div key={llave} className="flex flex-col gap-1">
          <h3 className="text-xl wrap-anywhere">{etiqueta}</h3>
          <ListaFilas aria-label={etiqueta}>
            {respuestas.map(({ x, texto }) => (
              <FilaLista key={x.id} titulo={texto} detalle={`${nombre(x.centro_id)}, ${diaYMes(x.fecha)}`} />
            ))}
          </ListaFilas>
        </div>
      ))}
      <Boton variante="secundario" className="self-start" ocupado={cargando} textoOcupado="Cargando…" onClick={() => setDias(dias + DIAS)}>
        Ver más antiguas
      </Boton>
    </div>
  )
}
