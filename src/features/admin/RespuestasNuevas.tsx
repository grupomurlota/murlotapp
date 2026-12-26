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
          .select('id, centro_id, fecha, datos')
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

  // Cada pregunta con sus palabras más nuevas y todas las opciones que ha tenido, aunque ya no se muestren.
  const preguntas = new Map<string, Campo>()
  for (const v of versiones) {
    for (const c of v.campos as unknown as Campo[]) {
      if (!esNueva(c.id)) continue
      const opciones = [...(c.opciones ?? []), ...(preguntas.get(c.id)?.opciones ?? []).filter((o) => !c.opciones?.some((x) => x.valor === o.valor))]
      preguntas.set(c.id, { ...c, opciones })
    }
  }
  const nombre = (id: string) => nombreCentro(centros.find((c) => c.id === id)?.nombre ?? 'Otro centro')
  const conRespuesta = [...preguntas.values()]
    .map((c) => ({ c, respuestas: datos.filter((x) => x.datos[c.id] !== undefined && x.datos[c.id] !== null && x.datos[c.id] !== '') }))
    .filter((x) => x.respuestas.length > 0)
  return (
    <div className="flex flex-col gap-5">
      <p className="text-base text-tinta-2">Últimos {dias} días.</p>
      {conRespuesta.length === 0 ? <p className="text-lg">Todavía no hay respuestas.</p> : null}
      {conRespuesta.map(({ c, respuestas }) => (
        <div key={c.id} className="flex flex-col gap-1">
          <h3 className="text-xl wrap-anywhere">{c.etiqueta}</h3>
          <ListaFilas aria-label={c.etiqueta}>
            {respuestas.map((x) => (
              <FilaLista key={x.id} titulo={enPalabras(x.datos[c.id], c)} detalle={`${nombre(x.centro_id)}, ${diaYMes(x.fecha)}`} />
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
