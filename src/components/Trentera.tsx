import { DibujoHuevo, type EstadoDibujo } from './Huevo'
import {
  HUEVOS_POR_TRENTERA,
  plural,
  resumenDia,
  resumenDiaCorto,
  resumenMes,
  resumenMesCorto,
  trenteraLlena,
  type EstadoDiaMes,
  type EstadoHuevoDia,
} from './trenteraConteo'

export type { EstadoDiaMes, EstadoHuevo, EstadoHuevoDia } from './trenteraConteo'

interface PropsComunes {
  /** Resumen en palabras debajo de la charola (por omisión, sí). Sin él, la pantalla lo dice con sus palabras. */
  resumen?: boolean
  /** `false` si ya va dentro de una franja pulpa: solo se dibujan los huecos, sin charola. */
  charola?: boolean
  className?: string
}

interface PropsDia extends PropsComunes {
  variante: 'dia'
  /** Un estado por rutina de hoy, en el orden en que se dibujan. */
  huevos: EstadoHuevoDia[]
  /** `false` si, aun con la charola llena, queda algo por terminar. */
  celebrar?: boolean
}

interface PropsMes extends PropsComunes {
  variante: 'mes'
  /** Un estado por día, del más antiguo al más reciente (máximo 30). */
  dias: EstadoDiaMes[]
  /** El último día es hoy: se marca con un aro. */
  hoy?: boolean
}

export type PropsTrentera = PropsDia | PropsMes

const DIBUJO: Record<EstadoHuevoDia | EstadoDiaMes, EstadoDibujo> = {
  vacio: 'vacio',
  borrador: 'a_medias',
  por_enviar: 'por_enviar',
  con_error: 'con_error',
  enviado: 'enviado',
  alerta: 'alerta',
  completo: 'enviado',
  parcial: 'a_medias',
  faltante: 'faltante',
  sin_dato: 'sin_dato',
}

// Medidas del dibujo en px. Si no cabe se encoge; la del día no crece y la del mes, hasta 480 px.
const MEDIDAS = {
  dia: { huevo: 56, separacion: 12 },
  mes: { huevo: 36, separacion: 6 },
}
const ANCHO_MAXIMO_MES = 480
/** Aire de la charola a cada lado (p-3). */
const ORILLA = 12

/**
 * La trentera: charola de huevos como indicador de cumplimiento (docs/05 §3).
 *
 * - «día» (Centros): un huevo por rutina de hoy, en 6 columnas (5 si no pasan de 5, para que se vean
 *   más grandes) y solo los renglones que hacen falta.
 * - «mes» (Mando): un huevo por día de los últimos 30, en 3 renglones de 10.
 *
 * Accesible: el dibujo es una sola imagen (`role="img"`) con todo el resumen en palabras; cada estado
 * tiene su dibujo, no solo su color.
 */
export function Trentera(props: PropsTrentera) {
  const { variante, resumen = true, charola = true, className = '' } = props
  const estados = variante === 'dia' ? props.huevos : props.dias
  const etiqueta = variante === 'dia' ? resumenDia(props.huevos) : resumenMes(props.dias)
  const corto = variante === 'dia' ? resumenDiaCorto(props.huevos) : resumenMesCorto(props.dias)
  const visibles = estados.slice(0, HUEVOS_POR_TRENTERA)
  // SUPUESTO: si un día hay más de 30 rutinas, se dibujan 30 y se avisa cuántas no caben.
  const noCaben = estados.length - visibles.length
  const llena = variante === 'dia' && props.celebrar !== false && trenteraLlena(props.huevos)
  const conHoy = variante === 'mes' && props.hoy === true && visibles.length > 0

  const { huevo, separacion } = MEDIDAS[variante]
  const columnas = variante === 'mes' ? 10 : visibles.length > 5 ? 6 : 5
  const paso = huevo + separacion
  const renglones = Math.max(1, Math.ceil(visibles.length / columnas))
  const ancho = columnas * paso - separacion
  const alto = renglones * paso - separacion
  const tope = variante === 'mes' ? ANCHO_MAXIMO_MES : ancho

  return (
    <div className={`flex w-full flex-col gap-2 ${className}`.trim()}>
      {visibles.length > 0 ? (
        <div className={charola ? 'rounded-xl bg-pulpa p-3' : ''} style={{ maxWidth: tope + (charola ? ORILLA * 2 : 0) }}>
          <svg
            role="img"
            aria-label={conHoy ? `${etiqueta}. El último es hoy` : etiqueta}
            viewBox={`0 0 ${ancho} ${alto}`}
            className="block h-auto w-full overflow-visible"
            data-variante={variante}
          >
            {visibles.map((estado, i) => {
              const x = (i % columnas) * paso
              const y = Math.floor(i / columnas) * paso
              const esHoy = conHoy && i === visibles.length - 1
              return (
                <g key={i} transform={`translate(${x} ${y}) scale(${huevo / 100})`} data-estado={estado} data-hoy={esHoy || undefined}>
                  <DibujoHuevo estado={DIBUJO[estado]} sobre="pulpa" marcado={esHoy} />
                </g>
              )
            })}
          </svg>
        </div>
      ) : null}

      {resumen ? (
        // El lector de pantalla ya lo oyó completo en la imagen; sin imagen, sí se lee.
        <p aria-hidden={visibles.length > 0 || undefined} className="text-base text-tinta-2">
          {corto}
          {conHoy ? '. El del aro es hoy.' : ''}
        </p>
      ) : null}

      {noCaben > 0 ? (
        <p className="text-base text-tinta-2">
          {plural(noCaben, 'rutina más no cabe', 'rutinas más no caben')} en la trentera; están en la lista.
        </p>
      ) : null}

      {llena ? (
        // Aparece con un pequeño salto; con «reducir movimiento» aparece sin animación.
        <p
          role="status"
          className="origin-left -rotate-3 self-start py-2 font-marcador text-3xl text-noche transition-[transform,opacity] duration-500 ease-out starting:scale-50 starting:opacity-0 motion-reduce:transition-none"
        >
          ¡Trentera llena!
        </p>
      ) : null}
    </div>
  )
}
