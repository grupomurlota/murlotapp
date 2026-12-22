import { useId, type ReactNode } from 'react'
import {
  HUEVOS_POR_TRENTERA,
  plural,
  resumenDia,
  resumenMes,
  trenteraLlena,
  type EstadoDiaMes,
  type EstadoHuevo,
} from './trenteraConteo'

export type { EstadoDiaMes, EstadoHuevo } from './trenteraConteo'

/**
 * La trentera: charola de 30 huevos (5 filas × 6 columnas) como indicador de cumplimiento (docs/05 §3).
 *
 * - Variante «día» (Centros): un huevo por rutina de hoy. Vacío (pendiente), medio lleno de yema
 *   (borrador, igual que su insignia «pendiente»), verde huevo con palomita (enviada) o yema llena
 *   con signo de admiración (enviada con alerta).
 *   Los huevos que sobran de 30 se dibujan con contorno tenue.
 * - Variante «mes» (Mando, bloque 4): un huevo por día de los últimos 30: completo, parcial,
 *   faltante o sin dato.
 *
 * Accesible: el dibujo es una sola imagen (`role="img"`) con un resumen en palabras; el color
 * nunca va solo (cada estado tiene su marca y la leyenda lo dice con palabras).
 */


interface PropsDia {
  variante: 'dia'
  /** Un estado por rutina de hoy, en el orden en que se dibujan. */
  huevos: EstadoHuevo[]
  /** Muestra la leyenda con palabras (por omisión, sí). */
  leyenda?: boolean
  className?: string
}

interface PropsMes {
  variante: 'mes'
  /** Un estado por día, del más antiguo al más reciente (máximo 30). */
  dias: EstadoDiaMes[]
  leyenda?: boolean
  className?: string
}

export type PropsTrentera = PropsDia | PropsMes

const COLUMNAS = 6
const ANCHO_CELDA = 40
const ALTO_CELDA = 46
const MARGEN = 8
const ANCHO = COLUMNAS * ANCHO_CELDA + MARGEN * 2
const ALTO = (HUEVOS_POR_TRENTERA / COLUMNAS) * ALTO_CELDA + MARGEN * 2

// Colores Trentera (los mismos tokens de src/index.css).
const C = {
  costal: '#FBFBF8',
  pulpa: '#D8D3C9',
  hueco: '#C4BDB0',
  tinta: '#14202A',
  tinta2: '#4A555E',
  verdeHuevo: '#B8CC9E',
  verdeTexto: '#5E5E14',
  yema: '#F2B32A',
  yemaTexto: '#2A1D00',
  granate: '#8A2E24',
}

/** Huevo dentro de una celda de 40 × 46 (más ancho abajo, como un huevo de verdad). */
const HUEVO = 'M20 6C27.5 6 33 17 33 26.5A13 13 0 0 1 7 26.5C7 17 12.5 6 20 6Z'
const PALOMITA = 'M13.5 27l4.5 4.5 8.5-9'
const TACHE = 'M15 21.5l10 10M25 21.5l-10 10'

type Dibujo = EstadoHuevo | EstadoDiaMes | 'sobrante'

function Huevo({ dibujo, idRecorte }: { dibujo: Dibujo; idRecorte: string }): ReactNode {
  switch (dibujo) {
    case 'enviado':
    case 'completo':
      return (
        <>
          <path d={HUEVO} fill={C.verdeHuevo} stroke={C.verdeTexto} strokeWidth={2} />
          <path d={PALOMITA} fill="none" stroke={C.tinta} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )
    case 'alerta':
      return (
        <>
          <path d={HUEVO} fill={C.yema} stroke={C.yemaTexto} strokeWidth={2} />
          <path d="M20 17v10" stroke={C.yemaTexto} strokeWidth={3.2} strokeLinecap="round" />
          <circle cx={20} cy={33} r={2} fill={C.yemaTexto} />
        </>
      )
    // Borrador (día) y parcial (mes) van en yema, como la insignia «pendiente»: algo falta.
    // El verde queda solo para lo enviado o completo (docs/05 §3).
    case 'borrador':
    case 'parcial':
      return (
        <>
          <path d={HUEVO} fill={C.costal} />
          <rect x={0} y={25} width={ANCHO_CELDA} height={20} fill={C.yema} clipPath={`url(#${idRecorte})`} />
          <path d={HUEVO} fill="none" stroke={C.yemaTexto} strokeWidth={2} />
          <path d="M8 25h24" stroke={C.yemaTexto} strokeWidth={1.5} />
        </>
      )
    case 'faltante':
      return (
        <>
          <path d={HUEVO} fill={C.costal} stroke={C.granate} strokeWidth={2.2} />
          <path d={TACHE} stroke={C.granate} strokeWidth={2.6} strokeLinecap="round" />
        </>
      )
    case 'sin_dato':
    case 'sobrante':
      return <path d={HUEVO} fill="none" stroke={C.tinta2} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="3 3" />
    case 'vacio':
    default:
      return <path d={HUEVO} fill={C.costal} stroke={C.tinta2} strokeWidth={2} />
  }
}

const LEYENDA_DIA: { dibujo: Dibujo; palabra: string }[] = [
  { dibujo: 'enviado', palabra: 'Enviada' },
  { dibujo: 'alerta', palabra: 'Con alerta' },
  { dibujo: 'borrador', palabra: 'En borrador' },
  { dibujo: 'vacio', palabra: 'Pendiente' },
]

const LEYENDA_MES: { dibujo: Dibujo; palabra: string }[] = [
  { dibujo: 'completo', palabra: 'Completo' },
  { dibujo: 'parcial', palabra: 'Parcial' },
  { dibujo: 'faltante', palabra: 'Faltante' },
  { dibujo: 'sin_dato', palabra: 'Sin dato' },
]

export function Trentera(props: PropsTrentera) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const idRecorte = `trentera-recorte-${id}`
  const { leyenda = true, className = '' } = props

  const estados: Dibujo[] = props.variante === 'dia' ? props.huevos : props.dias
  const etiqueta = props.variante === 'dia' ? resumenDia(props.huevos) : resumenMes(props.dias)
  const celdas: Dibujo[] = Array.from({ length: HUEVOS_POR_TRENTERA }, (_, i) => estados[i] ?? 'sobrante')
  // SUPUESTO: si un día hay más de 30 rutinas, se dibujan 30 y se avisa cuántas no caben.
  const noCaben = Math.max(0, estados.length - HUEVOS_POR_TRENTERA)
  const llena = props.variante === 'dia' && trenteraLlena(props.huevos)
  const elementosLeyenda = props.variante === 'dia' ? LEYENDA_DIA : LEYENDA_MES

  return (
    <div className={`flex flex-col items-center gap-3 ${className}`.trim()}>
      <svg
        role="img"
        aria-label={etiqueta}
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="h-auto w-full max-w-80"
        data-variante={props.variante}
      >
        <defs>
          <clipPath id={idRecorte}>
            <path d={HUEVO} />
          </clipPath>
        </defs>
        {/* Charola de cartón */}
        <rect x={1} y={1} width={ANCHO - 2} height={ALTO - 2} rx={18} fill={C.pulpa} stroke={C.hueco} strokeWidth={2} />
        {celdas.map((dibujo, i) => {
          const x = MARGEN + (i % COLUMNAS) * ANCHO_CELDA
          const y = MARGEN + Math.floor(i / COLUMNAS) * ALTO_CELDA
          return (
            <g key={i} transform={`translate(${x} ${y})`} data-estado={dibujo}>
              <ellipse cx={20} cy={26} rx={17} ry={19} fill={C.hueco} opacity={0.55} />
              <Huevo dibujo={dibujo} idRecorte={idRecorte} />
            </g>
          )
        })}
      </svg>

      {noCaben > 0 ? (
        <p className="text-base text-tinta-2">
          {plural(noCaben, 'rutina más no cabe', 'rutinas más no caben')} en la trentera; están en la lista.
        </p>
      ) : null}

      {llena ? (
        // Aparece con un pequeño salto; con «reducir movimiento» aparece sin animación.
        <p
          role="status"
          className="-rotate-2 font-marcador text-3xl text-verde-texto transition-[transform,opacity] duration-500 ease-out starting:scale-50 starting:opacity-0 motion-reduce:transition-none"
        >
          ¡Trentera llena!
        </p>
      ) : null}

      {leyenda ? (
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-base text-tinta-2" aria-label="Qué significa cada huevo">
          {elementosLeyenda.map(({ dibujo, palabra }) => (
            <li key={palabra} className="inline-flex items-center gap-1.5">
              <svg viewBox="0 0 40 46" className="h-6 w-5" aria-hidden="true" focusable="false">
                <Huevo dibujo={dibujo} idRecorte={idRecorte} />
              </svg>
              <span>{palabra}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
