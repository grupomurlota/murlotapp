import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { IndicadoresDeCentro } from './IndicadoresDeCentro'
import { TodaLaRed } from './TodaLaRed'
import { useDatosMando } from './useDatosMando'

/**
 * Mando → Indicadores (RF-MAN-03): toda la red por semana o, con `?centro=VER`, los últimos 14 días de un
 * centro. Red enlaza con el centro ya elegido.
 */
export function PaginaIndicadores() {
  const mando = useDatosMando()
  const [parametros] = useSearchParams()
  const codigo = parametros.get('centro')
  const contenido = useRef<HTMLDivElement>(null)
  const anterior = useRef(codigo)
  // De la red al centro y de regreso no cambia la ruta: el enlace que se tocó ya no está y el foco se perdería.
  useEffect(() => {
    if (anterior.current === codigo) return
    anterior.current = codigo
    if (document.activeElement === document.body) contenido.current?.focus({ preventScroll: true })
  }, [codigo])

  const { carga } = mando
  // Un código que no existe abre toda la red.
  const deCentro = codigo !== null && (carga.estado !== 'listo' || carga.datos.centros.some((c) => c.centro.codigo === codigo))
  const regreso = new URLSearchParams(parametros)
  regreso.delete('centro')
  return (
    <div ref={contenido} tabIndex={-1} className="focus:outline-none">
      {deCentro ? <IndicadoresDeCentro key={codigo} mando={mando} codigo={codigo} regreso={`/mando/indicadores${regreso.size > 0 ? `?${regreso}` : ''}`} /> : <TodaLaRed mando={mando} />}
    </div>
  )
}
