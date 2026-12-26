import { useCallback, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { frasesDeCambio } from '../../lib/routines/cambiosPlantilla'
import type { PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { ErrorCarga } from './Avisos'
import { RenglonAcciones } from './RenglonAcciones'
import { useCarga } from './useCarga'
import { comoVersion, diaYMes, type CentroDeRutina } from './usePlantillas'

interface Version {
  id: string
  version: number
  vigente_desde: string | null
  persona: string | null
  motivo: string | null
}

interface Props {
  cliente: SupabaseClient
  versiones: readonly PlantillaRutinaFila[]
  centros: readonly CentroDeRutina[]
  puedeEditar: boolean
  hayBorrador: boolean
  ocupado: boolean
  alRegresar: (p: PlantillaRutinaFila) => void
}

/** Quién cambió la rutina, cuándo, por qué y qué. Regresar a una versión publica otra con lo que decía esa. */
export function HistorialRutina({ cliente, versiones, centros, puedeEditar, hayBorrador, ocupado, alRegresar }: Props) {
  const codigo = versiones[0]!.codigo
  const cargar = useCallback(async () => {
    const { data, error } = await cliente.rpc('historial_de_plantilla', { p_codigo: codigo })
    if (error) throw error
    return data as Version[]
  }, [cliente, codigo])
  const { datos, cargando, error, recargar } = useCarga(cargar)
  const [elegida, setElegida] = useState<string | null>(null)
  const disparador = useRef<HTMLButtonElement | null>(null)
  if (error) return <ErrorCarga mensaje={error} ocupado={cargando} alReintentar={recargar} />
  if (!datos) return <Cargando texto="Cargando el historial…" />

  const nombres = new Map(centros.map((c) => [c.codigo, c.nombre]))
  const originales = datos.filter((v) => v.version <= 100).length
  const nombreDe = (v: Version) => (v.vigente_desde ? diaYMes(v.vigente_desde) : originales > 1 ? `Versión original ${v.version}` : 'Versión original')
  return (
    <ul role="list" className="[&>:first-child]:border-t-0">
      {datos.map((v, i) => {
        const fila = versiones.find((p) => p.id === v.id)
        const previa = versiones.find((p) => p.id === (fila?.anterior_id ?? datos[i + 1]?.id))
        const cambios = fila && previa ? frasesDeCambio(comoVersion(previa), comoVersion(fila), nombres) : []
        const esLaDeHoy = i === 0
        return (
          <RenglonAcciones
            key={v.id}
            titulo={[nombreDe(v), v.persona].filter(Boolean).join(', ')}
            detalle={v.motivo}
            sinAcciones={elegida === v.id}
            acciones={
              puedeEditar && !esLaDeHoy && fila ? (
                <Boton
                  variante="secundario"
                  disabled={ocupado}
                  onClick={(e) => {
                    disparador.current = e.currentTarget
                    setElegida(v.id)
                  }}
                >
                  Regresar a esta <span className="sr-only">{nombreDe(v)}</span>
                </Boton>
              ) : null
            }
          >
            {elegida === v.id && hayBorrador ? (
              <p role="alert" className="text-base font-bold">
                Primero publica o descarta tu borrador.
              </p>
            ) : elegida === v.id && fila ? (
              <Confirmar
                pregunta={v.vigente_desde ? `¿Regresar a la versión del ${diaYMes(v.vigente_desde)}?` : `¿Regresar a la ${nombreDe(v).toLowerCase()}?`}
                textoConfirmar="Sí, regresar"
                peligro={false}
                ocupado={ocupado}
                disparador={disparador}
                alConfirmar={() => alRegresar(fila)}
                alCancelar={() => setElegida(null)}
              >
                Se publica como un cambio nuevo.
              </Confirmar>
            ) : cambios.length > 0 ? (
              <details>
                <summary className="flex min-h-12 cursor-pointer items-center font-bold text-enlace underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-tinta">
                  Qué cambió <span className="sr-only">{nombreDe(v)}</span>
                </summary>
                <ul role="list" className="flex list-disc flex-col gap-1 pl-5 text-base wrap-anywhere">
                  {cambios.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </details>
            ) : null}
          </RenglonAcciones>
        )
      })}
    </ul>
  )
}
