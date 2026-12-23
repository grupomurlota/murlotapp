/**
 * Un huevo de la trentera en su hueco, con la forma de la marca (más ancho abajo). Lo usan la charola
 * y los renglones. El color nunca va solo: cada estado tiene su dibujo.
 *
 * - `vacio`: hueco con borde punteado (falta hacerlo)
 * - `a_medias`: lleno hasta la mitad (borrador)
 * - `por_enviar`: lleno, con flecha hacia arriba (guardado en el celular, espera señal)
 * - `con_error`: lleno, con tache (guardado en el celular, no se pudo enviar)
 * - `enviado`: con palomita
 * - `alerta`: café con signo de admiración (enviado con aviso)
 * - `faltante`: hueco con tache (día que se quedó sin capturar)
 * - `sin_dato`: hueco con una raya
 */
export type EstadoDibujo = 'enviado' | 'a_medias' | 'por_enviar' | 'con_error' | 'vacio' | 'alerta' | 'faltante' | 'sin_dato'

// Dibujo de 100 × 100: el huevo ocupa 70 × 90 y su parte más ancha queda a 58 % de la altura.
const HUEVO = 'M15 57A35 52 0 0 1 85 57A35 38 0 0 1 15 57Z'
const MITAD = 'M15.2 52H84.8A35 52 0 0 1 85 57A35 38 0 0 1 15 57A35 52 0 0 1 15.2 52Z'

const Brillo = () => <ellipse cx={37} cy={24} rx={8} ry={7} className="fill-white/55" />

interface PropsDibujo {
  estado: EstadoDibujo
  /** Sobre qué va: en la charola (pulpa) el hueco es más oscuro; en un renglón (costal), pulpa. */
  sobre?: 'costal' | 'pulpa'
  /** Aro noche alrededor: el huevo de hoy. */
  marcado?: boolean
}

/** El dibujo (un `<g>` de 100 × 100) para usarlo dentro de otro SVG, como la charola. */
export function DibujoHuevo({ estado, sobre = 'costal', marcado = false }: PropsDibujo) {
  const hueco = sobre === 'pulpa' ? 'fill-pulpa-oscura' : 'fill-pulpa'
  const borde = marcado
    ? 'stroke-noche'
    : estado === 'vacio' || estado === 'faltante'
      ? 'stroke-hueco-borde'
      : 'stroke-transparent'
  const trazo = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <>
      <circle
        cx={50}
        cy={50}
        r={47}
        vectorEffect="non-scaling-stroke"
        strokeWidth={marcado ? 3 : 2}
        strokeDasharray={estado === 'vacio' && !marcado ? '5 4' : undefined}
        className={`${hueco} ${borde}`}
      />
      {estado === 'enviado' ? (
        <>
          <path d={HUEVO} className="fill-huevo-verde" />
          <Brillo />
          <path d="M35.5 51.500l9.5 9.500L65 41" {...trazo} strokeWidth={7} className="stroke-noche" />
        </>
      ) : estado === 'a_medias' ? (
        <>
          <path d={HUEVO} className="fill-huevo-crema" />
          <path d={MITAD} className="fill-huevo-azul" />
          <Brillo />
          {/* La raya del nivel se ve aunque no se distinga el azul del crema (1.4:1 entre ellos). */}
          <path d="M17 52h66" {...trazo} strokeWidth={4} className="stroke-noche" />
        </>
      ) : estado === 'por_enviar' ? (
        <>
          <path d={HUEVO} className="fill-huevo-azul" />
          <Brillo />
          <path d="M50 70V40M37 52l13-13 13 13" {...trazo} strokeWidth={7} className="stroke-noche" />
        </>
      ) : estado === 'con_error' ? (
        <>
          <path d={HUEVO} className="fill-huevo-crema" />
          <Brillo />
          <path d="M38 45l24 24M62 45L38 69" {...trazo} strokeWidth={8} className="stroke-noche" />
        </>
      ) : estado === 'alerta' ? (
        <>
          <path d={HUEVO} className="fill-huevo-cafe" />
          <Brillo />
          <path d="M50 34v22M50 70v.1" {...trazo} strokeWidth={9} className="stroke-white" />
        </>
      ) : estado === 'faltante' ? (
        <path d="M37 37l26 26M63 37L37 63" {...trazo} strokeWidth={7} className="stroke-noche" />
      ) : estado === 'sin_dato' ? (
        <path d="M37 50h26" {...trazo} strokeWidth={7} className="stroke-hueco-borde" />
      ) : null}
    </>
  )
}

interface Props extends PropsDibujo {
  /** Si se indica, es una imagen con ese nombre; sin ella es decorativo (el texto de al lado lo dice). */
  etiqueta?: string
  className?: string
}

/** Un huevo suelto (40 px por omisión). */
export function Huevo({ estado, sobre, marcado, etiqueta, className = 'size-10' }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={`shrink-0 overflow-visible ${className}`}
      focusable="false"
      data-huevo={estado}
      {...(etiqueta ? { role: 'img', 'aria-label': etiqueta } : { 'aria-hidden': true })}
    >
      <DibujoHuevo estado={estado} sobre={sobre} marcado={marcado} />
    </svg>
  )
}
