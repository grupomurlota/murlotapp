import { useRef, useState } from 'react'
import { aNumero } from '../lib/routines/calcular'
import { Boton } from './Boton'
import { Icono } from './Icono'
import { MarcoCampo } from './MarcoCampo'
import { describirCampo } from './estilosCampo'

interface Props {
  /** id del cuadro de texto (el foco va aquí si hay un error). */
  id: string
  etiqueta: string
  /** Lo que escribió la persona, tal cual ("1,250"). Vacío si no hay valor. */
  valor: string
  onCambio: (valor: string) => void
  /** Número con decimales (teclado con punto) o entero (teclado numérico). */
  decimal?: boolean
  unidad?: string
  min?: number
  max?: number
  /** Valor de ayer. Se lee junto a la etiqueta y los botones +/− parten de él. */
  sugerido?: number | null
  /**
   * Mientras el cuadro está vacío, ofrece «Usar 388, como ayer». Solo para lo que casi no cambia
   * (aves presentes); nunca para mortalidad, huevo ni alimento.
   */
  ofrecerIgual?: boolean
  ayuda?: string
  obligatorio?: boolean
  errores?: string[]
  avisos?: string[]
}

const formato = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 })

function redondear(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Unidad corta («aves», «kg»): cabe junto al número. Las largas van arriba del cuadro. */
const UNIDAD_CORTA = 6

const CLASE_BOTON =
  'inline-flex min-h-15 w-16 shrink-0 items-center justify-center bg-pulpa text-noche hover:bg-pulpa-oscura ' +
  'focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta disabled:cursor-not-allowed'

/**
 * Campo numérico de captura (docs/05 §9): − cuadro + en una sola pieza de 60 px, teclado numérico,
 * unidad visible y número grande. El cuadro empieza vacío de verdad: el dato de ayer va aparte, para
 * que nadie crea que ya lo capturó. Si está vacío, los botones parten del valor de ayer (o de cero).
 * SUPUESTO: los botones suman o restan 1 también en los campos con decimales.
 */
export function CampoNumero({
  id,
  etiqueta,
  valor,
  onCambio,
  decimal = false,
  unidad,
  min,
  max,
  sugerido,
  ofrecerIgual = false,
  ayuda,
  obligatorio,
  errores = [],
  avisos = [],
}: Props) {
  const botonSumar = useRef<HTMLButtonElement>(null)
  // Lo que quedó al tocar un botón, para el lector de pantalla (al teclear ya se oye solo).
  const [anuncio, setAnuncio] = useState('')
  const actual = aNumero(valor)
  const base = actual ?? sugerido ?? min ?? 0

  const poner = (n: number) => {
    onCambio(String(n))
    setAnuncio(`${etiqueta}: ${formato.format(n)}`)
  }

  const mover = (delta: number) => {
    // Desde vacío, el primer toque parte del sugerido (o del mínimo) y ya suma o resta.
    let n = redondear(base + delta)
    if (min !== undefined && n < min) n = min
    else if (min === undefined && n < 0) n = 0
    if (max !== undefined && n > max) n = max
    poner(n)
  }

  const ayer = sugerido ?? null
  const ofrece = ofrecerIgual && ayer !== null && valor.trim() === ''
  const unidadCorta = unidad !== undefined && unidad.length <= UNIDAD_CORTA
  const conError = errores.length > 0
  const puedeRestar = !(actual !== null && actual <= (min ?? 0))
  const puedeSumar = !(actual !== null && max !== undefined && actual >= max)

  const usarAyer = () => {
    if (ayer === null) return
    poner(ayer)
    // Este botón desaparece. El foco pasa a «Sumar 1» y no al cuadro, que abriría el teclado.
    botonSumar.current?.focus()
  }

  return (
    <MarcoCampo
      id={id}
      etiqueta={etiqueta}
      obligatorio={obligatorio}
      ayuda={ayuda}
      errores={errores}
      avisos={avisos}
      derecha={
        ayer !== null ? (
          // Mientras se ofrece «Usar 388, como ayer», aquí sobraría: solo lo dice el lector de pantalla.
          <p id={`${id}-ayer`} className={ofrece ? 'sr-only' : 'text-base text-tinta-2'}>
            {`Ayer ${formato.format(ayer)}`}
          </p>
        ) : undefined
      }
      despues={
        ofrece ? (
          <Boton variante="enlace" tamano="captura" onClick={usarAyer} className="self-start">
            {`Usar ${formato.format(ayer)}, como ayer`}
            <span className="sr-only">{`, en ${etiqueta}`}</span>
          </Boton>
        ) : null
      }
    >
      {unidad && !unidadCorta ? (
        <p className="text-lg leading-snug text-tinta-2">
          En <span id={`${id}-unidad`}>{unidad}</span>
        </p>
      ) : null}
      <div
        className={`flex items-stretch overflow-hidden rounded-md border-2 bg-white has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-tinta ${
          conError ? 'border-error' : 'border-noche'
        }`}
      >
        <button type="button" onClick={() => mover(-1)} disabled={!puedeRestar} aria-label={`Restar 1 a ${etiqueta}`} className={CLASE_BOTON}>
          <Icono nombre="restar" className={`size-7 ${puedeRestar ? '' : 'opacity-40'}`} />
        </button>
        <input
          id={id}
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          autoComplete="off"
          enterKeyHint="next"
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          aria-required={obligatorio || undefined}
          aria-invalid={conError || undefined}
          aria-describedby={describirCampo(id, { ayuda, errores, avisos }, unidad ? `${id}-unidad` : null, ayer !== null ? `${id}-ayer` : null)}
          className={`w-0 min-w-0 flex-1 scroll-mt-2 scroll-mb-2 bg-transparent px-1 text-center font-titulo font-extrabold text-noche outline-none ${valor.length > 6 ? 'text-xl' : 'text-3xl'}`}
        />
        {unidad && unidadCorta ? (
          <span id={`${id}-unidad`} className="flex shrink-0 items-center pr-3 text-base text-tinta-2">
            {unidad}
          </span>
        ) : null}
        <button
          ref={botonSumar}
          type="button"
          onClick={() => mover(1)}
          disabled={!puedeSumar}
          aria-label={`Sumar 1 a ${etiqueta}`}
          className={CLASE_BOTON}
        >
          <Icono nombre="sumar" className={`size-7 ${puedeSumar ? '' : 'opacity-40'}`} />
        </button>
      </div>
      <span aria-live="polite" className="sr-only">
        {anuncio}
      </span>
    </MarcoCampo>
  )
}
