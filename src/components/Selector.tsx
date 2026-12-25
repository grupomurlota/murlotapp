import { useId } from 'react'
import { Icono } from './Icono'

export interface OpcionSelector<V extends string = string> {
  valor: V
  etiqueta: string
  /** Cuántos hay («Abiertas 14»). */
  cuenta?: number
}

interface Props<V extends string> {
  /** Qué se filtra («Alertas que se ven»). */
  etiqueta: string
  /** La etiqueta también se ve; por omisión solo la dice el lector de pantalla. */
  etiquetaVisible?: boolean
  opciones: OpcionSelector<V>[]
  valor: V
  onCambio: (valor: V) => void
}

/**
 * Filtro de una sola opción, en una pieza (radios nativos: se mueve con las flechas del teclado). La
 * elegida va en noche y con palomita. Si no caben en un renglón, bajan al siguiente.
 */
export function Selector<V extends string>({ etiqueta, etiquetaVisible = false, opciones, valor, onCambio }: Props<V>) {
  const nombre = useId()
  return (
    <fieldset className="min-w-0">
      <legend className={etiquetaVisible ? 'mb-1.5 text-base font-bold' : 'sr-only'}>{etiqueta}</legend>
      {/* Los bordes de 2 px se enciman para que sea una sola pieza. */}
      <div className="flex flex-wrap pb-0.5 pl-0.5">
        {opciones.map((o) => {
          const elegida = o.valor === valor
          return (
            <label
              key={o.valor}
              className={`relative -mb-0.5 -ml-0.5 inline-flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-1.5 border-2 border-noche px-3 text-base font-bold leading-tight has-[:focus-visible]:z-10 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${
                elegida ? 'bg-noche text-white' : 'bg-costal text-noche hover:bg-pulpa'
              }`}
            >
              <input
                type="radio"
                name={nombre}
                value={o.valor}
                checked={elegida}
                onChange={() => onCambio(o.valor)}
                className="sr-only"
              />
              {elegida ? <Icono nombre="palomita" className="size-5 shrink-0" /> : null}
              <span>{o.etiqueta}</span>
              {o.cuenta !== undefined ? <span className="font-normal tabular-nums">{o.cuenta}</span> : null}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
