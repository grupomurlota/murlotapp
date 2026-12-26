import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { fechaHoyMexico, type PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { AvisosGuardado, ErrorCarga } from './Avisos'
import { EditorRutina, type Mensaje } from './EditorRutina'
import { useCarga } from './useCarga'
import { cuandoEntra, diaYMes, leerRutinas, type Borrador, type DatosRutinas } from './usePlantillas'

/** Dinero, plan semanal y firma tienen su propia pantalla. La base también las cierra (`libertades_de_plantilla`). */
const CERRADAS = ['R-17', 'R-20', 'R-21']

function estadoDe(p: PlantillaRutinaFila, borradores: readonly Borrador[]): string {
  if (borradores.some((b) => b.codigo === p.codigo)) return 'Borrador sin publicar'
  if (!p.vigente_desde) return 'Sin cambios'
  return p.vigente_desde > fechaHoyMexico() ? `Entra ${cuandoEntra(p.vigente_desde).split(',')[0]}` : `Cambió el ${diaYMes(p.vigente_desde)}`
}

/**
 * Administración → Rutinas (RF-ADM-02): los textos, las preguntas, los días y los centros de cada rutina. Publica quien
 * administra la app; Dirección lo ve. Publicar agrega una versión: lo capturado se queda con la suya.
 */
export function SeccionRutinas({ cliente, puedeEditar }: { cliente: SupabaseClient; puedeEditar: boolean }) {
  const [parametros] = useSearchParams()
  const cargar = useCallback(() => leerRutinas(cliente), [cliente])
  const { datos, cargando, error, recargar, fijar } = useCarga<DatosRutinas | 'falta'>(cargar)
  /** Al publicar o descartar, el editor empieza de nuevo con lo que hay en la base. */
  const [vuelta, setVuelta] = useState(0)
  const [mensaje, setMensaje] = useState<Mensaje>({})

  const alGuardar = useCallback(
    (b: Borrador) => {
      setMensaje({})
      fijar((d) => (d && d !== 'falta' ? { ...d, borradores: [...d.borradores.filter((x) => x.codigo !== b.codigo), b] } : d))
    },
    [fijar],
  )
  /** Verdadero si se pudo leer otra vez. */
  const empezarDeNuevo = async (nuevo: Mensaje): Promise<boolean> => {
    try {
      const nuevos = await leerRutinas(cliente)
      fijar(() => nuevos)
      setVuelta((n) => n + 1)
      setMensaje(nuevo)
      return true
    } catch {
      return false
    }
  }

  if (!datos) return error ? <ErrorCarga mensaje={error} ocupado={cargando} alReintentar={recargar} /> : <Cargando texto="Cargando rutinas…" />
  if (datos === 'falta') return <EstadoVacio nota="Todavía no está disponible." />

  const vigentes = datos.todas.filter((p) => p.vigente && !CERRADAS.includes(p.codigo))
  const abierta = vigentes.find((p) => p.codigo === parametros.get('rutina'))
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <AvisosGuardado error={mensaje.error ?? error} exito={mensaje.exito} />
      {abierta ? (
        <EditorRutina
          key={`${abierta.codigo}|${vuelta}`}
          cliente={cliente}
          datos={datos}
          base={abierta}
          puedeEditar={puedeEditar}
          alGuardar={alGuardar}
          empezarDeNuevo={empezarDeNuevo}
        />
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl">Rutinas</h2>
            <p className="text-base text-tinta-2">
              {puedeEditar ? 'Cambia los textos y las preguntas. Los centros ven el cambio cuando lo publicas.' : 'Solo quien administra la app puede cambiarlas.'}
            </p>
          </div>
          <ListaFilas fuerte aria-label="Rutinas">
            {vigentes.map((p) => (
              <FilaLista key={p.id} a={`?rutina=${p.codigo}`} titulo={p.nombre} detalle={estadoDe(p, datos.borradores)} />
            ))}
          </ListaFilas>
          <p className="text-base text-tinta-2">Caja chica, plan semanal e informe semanal no se cambian aquí.</p>
        </>
      )}
    </div>
  )
}
