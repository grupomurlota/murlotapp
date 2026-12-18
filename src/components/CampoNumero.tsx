import { aNumero } from '../lib/routines/calcular'
import { Icono } from './Icono'
import { MensajeCampo } from './MensajeCampo'
import { describirCon } from './describirCon'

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
  /** Valor sugerido (el de ayer). Se muestra como pista y los botones +/− parten de él. */
  sugerido?: number | null
  ayuda?: string
  obligatorio?: boolean
  errores?: string[]
  avisos?: string[]
}

const formato = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 })

function redondear(n: number): number {
  return Math.round(n * 1000) / 1000
}

/**
 * Campo numérico de captura (docs/05 §9): botones − y + de 56 px, teclado numérico, unidad
 * visible y texto de 18 px o más. Si el cuadro está vacío, los botones parten del valor de ayer
 * (o de cero).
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
  ayuda,
  obligatorio,
  errores = [],
  avisos = [],
}: Props) {
  const actual = aNumero(valor)
  const base = actual ?? sugerido ?? min ?? 0

  const mover = (delta: number) => {
    // Desde vacío, el primer toque parte del sugerido (o del mínimo) y ya suma o resta.
    let n = redondear(base + delta)
    if (min !== undefined && n < min) n = min
    else if (min === undefined && n < 0) n = 0
    if (max !== undefined && n > max) n = max
    onCambio(String(n))
  }

  const idAyuda = ayuda ? `${id}-ayuda` : null
  const idSugerido = sugerido !== null && sugerido !== undefined ? `${id}-ayer` : null
  const idUnidad = unidad ? `${id}-unidad` : null
  const idError = errores.length > 0 ? `${id}-error` : null
  const idAviso = avisos.length > 0 ? `${id}-aviso` : null
  const puedeRestar = !(actual !== null && actual <= (min ?? 0))
  const puedeSumar = !(actual !== null && max !== undefined && actual >= max)

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-xl font-semibold">
        {etiqueta}
        {obligatorio ? null : <span className="font-normal text-tinta-2"> (opcional)</span>}
      </label>
      {ayuda ? (
        <p id={idAyuda ?? undefined} className="text-lg text-tinta-2">
          {ayuda}
        </p>
      ) : null}
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => mover(-1)}
          disabled={!puedeRestar}
          aria-label={`Restar 1 a ${etiqueta}`}
          className="inline-flex size-14 shrink-0 items-center justify-center rounded-xl border-2 border-boton bg-costal text-boton hover:bg-pulpa focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:opacity-50"
        >
          <Icono nombre="restar" className="size-7" />
        </button>
        <div
          className={`flex min-h-14 min-w-0 flex-1 items-center rounded-xl border-2 bg-white px-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-tinta ${
            errores.length > 0 ? 'border-granate' : 'border-tinta-2'
          }`}
        >
          <input
            id={id}
            type="text"
            inputMode={decimal ? 'decimal' : 'numeric'}
            autoComplete="off"
            enterKeyHint="next"
            value={valor}
            placeholder={idSugerido ? formato.format(sugerido as number) : undefined}
            onChange={(e) => onCambio(e.target.value)}
            aria-invalid={errores.length > 0 || undefined}
            aria-describedby={describirCon(idUnidad, idSugerido, idAyuda, idError, idAviso)}
            className="min-w-0 flex-1 scroll-mt-36 scroll-mb-24 bg-transparent py-2 text-right font-titulo text-3xl font-semibold text-tinta outline-none placeholder:text-tinta-2/60"
          />
          {unidad ? (
            <span id={idUnidad ?? undefined} className="ml-2 shrink-0 text-lg text-tinta-2">
              {unidad}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => mover(1)}
          disabled={!puedeSumar}
          aria-label={`Sumar 1 a ${etiqueta}`}
          className="inline-flex size-14 shrink-0 items-center justify-center rounded-xl border-2 border-boton bg-costal text-boton hover:bg-pulpa focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:opacity-50"
        >
          <Icono nombre="sumar" className="size-7" />
        </button>
      </div>
      {idSugerido ? (
        <p id={idSugerido} className="text-lg text-tinta-2">
          Ayer: {formato.format(sugerido as number)}
          {unidad ? ` ${unidad}` : ''}
        </p>
      ) : null}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={errores} />
      <MensajeCampo id={`${id}-aviso`} tipo="aviso" mensajes={avisos} />
    </div>
  )
}
