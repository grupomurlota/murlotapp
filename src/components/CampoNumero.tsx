import { useRef, useState, type CSSProperties } from 'react'
import { t } from '../lib/idioma/idioma'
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
  /** Puede ser menor que cero, como una temperatura: los teclados de números de algunos celulares no traen el signo menos. */
  bajoCero?: boolean
  /** Valor de ayer. Se lee junto a la etiqueta y los botones +/− parten de él. */
  sugerido?: number | null
  /** En qué se midió el sugerido, si no siempre es lo mismo («Ayer 2 costales de 25 kg»). */
  unidadSugerido?: string
  /** La captura no es de hoy: el sugerido es «del día anterior», no «de ayer». */
  deOtroDia?: boolean
  /**
   * Mientras el cuadro está vacío, ofrece «Usar 388, como ayer». Solo para lo que casi no cambia
   * (aves presentes); nunca para mortalidad, huevo ni alimento.
   */
  ofrecerIgual?: boolean
  /** Mientras el cuadro está vacío, ofrece ese número con un toque («Todas: 498»). Nunca se llena solo. */
  atajo?: { texto: string; valor: number } | null
  ayuda?: string
  obligatorio?: boolean
  /** Ver `MarcoCampo`. */
  sinOpcional?: boolean
  errores?: string[]
  avisos?: string[]
}

const formato = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 })

function redondear(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Unidad corta («aves», «kg»): cabe junto al número. Las largas van arriba del cuadro. */
const UNIDAD_CORTA = 6

// 60 px fijos, no 4rem: con letra grande los botones no crecen y el espacio es para el número.
const CLASE_BOTON =
  'inline-flex min-h-15 items-center justify-center bg-pulpa text-noche hover:bg-pulpa-oscura ' +
  'focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-tinta disabled:cursor-not-allowed'
const CLASE_SIGNO = 'size-[min(1.75rem,36px)]'

/**
 * Campo numérico de captura (docs/05 §9): − cuadro + en una sola pieza de 60 px, teclado numérico,
 * unidad visible y número grande. El cuadro empieza vacío de verdad: el dato de ayer va aparte, para
 * que nadie crea que ya lo capturó. Si está vacío, los botones parten del valor de ayer (o de cero).
 *
 * El número siempre se ve completo, también con letra grande o pantalla angosta: el cuadro guarda
 * lugar para todas sus cifras, la unidad baja de renglón cuando no caben los dos y, si ni así
 * alcanza, la letra del número se encoge (nunca a menos de 16 px).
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
  bajoCero = false,
  sugerido,
  unidadSugerido,
  deOtroDia = false,
  ofrecerIgual = false,
  atajo = null,
  ayuda,
  obligatorio,
  sinOpcional,
  errores = [],
  avisos = [],
}: Props) {
  const botonSumar = useRef<HTMLButtonElement>(null)
  // Lo que quedó al tocar un botón, para el lector de pantalla (al teclear ya se oye solo).
  const [anuncio, setAnuncio] = useState('')
  const actual = aNumero(valor)
  const base = actual ?? sugerido ?? Math.max(min ?? 0, 0)

  const poner = (n: number) => {
    onCambio(String(n))
    setAnuncio(`${etiqueta}: ${formato.format(n)}`)
  }

  const mover = (delta: number) => {
    // Desde vacío, el primer toque parte del sugerido (o del mínimo) y ya suma o resta.
    let n = redondear(base + delta)
    if (min !== undefined && n < min) n = min
    else if (min === undefined && !bajoCero && n < 0) n = 0
    if (max !== undefined && n > max) n = max
    poner(n)
  }

  const ayer = sugerido ?? null
  const deAyer = ayer === null ? '' : `${formato.format(ayer)}${unidadSugerido ? ` ${unidadSugerido}` : ''}`
  const ofrece = ofrecerIgual && ayer !== null && valor.trim() === ''
  const toque = ofrece && ayer !== null ? { texto: deOtroDia ? t('Usar {n}, como el día anterior', { n: formato.format(ayer) }) : t('Usar {n}, como ayer', { n: formato.format(ayer) }), valor: ayer } : valor.trim() === '' ? atajo : null
  const unidadCorta = unidad !== undefined && unidad.length <= UNIDAD_CORTA
  const conError = errores.length > 0
  // Lugar que el cuadro guarda para el número: sus cifras, y al menos tres mientras está vacío.
  const cifras = Math.max(3, valor.length)
  const puedeRestar = !(actual !== null && actual <= (min ?? (bajoCero ? -Infinity : 0)))
  const puedeSumar = !(actual !== null && max !== undefined && actual >= max)

  const usarAtajo = () => {
    if (!toque) return
    poner(toque.valor)
    // Este botón desaparece. El foco pasa a «Sumar 1» y no al cuadro, que abriría el teclado.
    botonSumar.current?.focus()
  }

  return (
    <MarcoCampo
      id={id}
      etiqueta={etiqueta}
      obligatorio={obligatorio}
      sinOpcional={sinOpcional}
      ayuda={ayuda}
      errores={errores}
      avisos={avisos}
      derecha={
        ayer !== null ? (
          // Mientras se ofrece «Usar 388, como ayer», aquí sobraría: solo lo dice el lector de pantalla.
          <p id={`${id}-ayer`} className={ofrece ? 'sr-only' : 'text-base text-tinta-2'}>
            {deOtroDia ? t('Día anterior: {n}', { n: deAyer }) : t('Ayer {n}', { n: deAyer })}
          </p>
        ) : undefined
      }
      despues={
        toque ? (
          <Boton variante="enlace" tamano="captura" onClick={usarAtajo} className="self-start">
            {toque.texto}
            <span className="sr-only">{t(', en {campo}', { campo: etiqueta })}</span>
          </Boton>
        ) : null
      }
    >
      {unidad && !unidadCorta ? (
        <p className="text-lg leading-snug text-tinta-2">
          {t('En')} <span id={`${id}-unidad`}>{unidad}</span>
        </p>
      ) : null}
      <div
        className={`grid grid-cols-[60px_minmax(0,1fr)_60px] items-stretch overflow-hidden rounded-md border-2 bg-white has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-tinta ${
          conError ? 'border-error' : 'border-noche'
        }`}
      >
        <button type="button" onClick={() => mover(-1)} disabled={!puedeRestar} aria-label={t('Restar 1 a {campo}', { campo: etiqueta })} className={CLASE_BOTON}>
          <Icono nombre="restar" className={`${CLASE_SIGNO} ${puedeRestar ? '' : 'opacity-40'}`} />
        </button>
        {/* El número y su unidad: juntos si caben; si no, la unidad baja y el número se queda entero. */}
        <div className="@container flex min-w-0 flex-wrap items-stretch justify-center">
          <input
            id={id}
            type="text"
            inputMode={bajoCero ? 'text' : decimal ? 'decimal' : 'numeric'}
            autoComplete="off"
            enterKeyHint="next"
            value={valor}
            onChange={(e) => onCambio(e.target.value)}
            aria-required={obligatorio || undefined}
            aria-invalid={conError || undefined}
            aria-describedby={describirCampo(id, { ayuda, errores, avisos }, unidad ? `${id}-unidad` : null, ayer !== null ? `${id}-ayer` : null)}
            // Cada cifra de la letra de títulos mide hasta 0.67 em (el cero): de ahí el 0.68 de la clase.
            style={{ '--cifras': cifras, '--letra': valor.length > 6 ? '1.25rem' : '1.875rem' } as CSSProperties}
            className={`w-0 min-w-[min(100%,calc(var(--cifras)_*_1ch_+_0.5rem))] flex-1 scroll-mt-2 scroll-mb-2 bg-transparent px-1 text-center font-titulo text-[length:max(16px,min(var(--letra),calc((100cqw_-_0.5rem)_/_var(--cifras)_/_0.68)))] leading-tight font-extrabold text-noche outline-none`}
          />
          {unidad && unidadCorta ? (
            <span id={`${id}-unidad`} className="flex max-w-full shrink-0 items-center pr-3 pl-1 text-base text-tinta-2">
              {unidad}
            </span>
          ) : null}
        </div>
        <button
          ref={botonSumar}
          type="button"
          onClick={() => mover(1)}
          disabled={!puedeSumar}
          aria-label={t('Sumar 1 a {campo}', { campo: etiqueta })}
          className={CLASE_BOTON}
        >
          <Icono nombre="sumar" className={`${CLASE_SIGNO} ${puedeSumar ? '' : 'opacity-40'}`} />
        </button>
      </div>
      <span aria-live="polite" className="sr-only">
        {anuncio}
      </span>
    </MarcoCampo>
  )
}
