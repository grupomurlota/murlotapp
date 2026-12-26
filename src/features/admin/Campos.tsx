import { useId, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'
import { MarcoCampo } from '../../components/MarcoCampo'
import { clasesCampo, describirCampo, type MensajesCampo, type TamanoCampo } from '../../components/estilosCampo'

type PropsOpciones = MensajesCampo &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
    id: string
    etiqueta: string
    /** Sin esto, la etiqueta dice «(opcional)». */
    obligatorio?: boolean
    /** `captura` en Centros: 56 px y 18 px. */
    tamano?: TamanoCampo
  }

/** Lista desplegable con el mismo marco que `CampoTexto`. */
export function CampoOpciones({ id, etiqueta, obligatorio, tamano = 'normal', ayuda, errores = [], children, ...resto }: PropsOpciones) {
  return (
    <MarcoCampo id={id} etiqueta={etiqueta} obligatorio={obligatorio} tamano={tamano} ayuda={ayuda} errores={errores}>
      <select
        {...resto}
        id={id}
        aria-required={obligatorio || undefined}
        aria-invalid={errores.length > 0 || undefined}
        aria-describedby={describirCampo(id, { ayuda, errores })}
        className={clasesCampo({ tamano, conError: errores.length > 0 })}
      >
        {children}
      </select>
    </MarcoCampo>
  )
}

interface PropsCasilla extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  etiqueta: string
  /** Lo que se agrega a la etiqueta para el lector de pantalla, si la casilla se repite. */
  deQue?: string
}

/** Casilla de 48 px de alto con su etiqueta al lado (toda la fila se puede tocar). */
export function CampoCasilla({ etiqueta, deQue, className = '', ...resto }: PropsCasilla) {
  const id = useId()
  return (
    <label htmlFor={id} className={`inline-flex min-h-12 cursor-pointer items-center gap-2.5 self-start text-base ${className}`.trim()}>
      <input
        id={id}
        type="checkbox"
        className="size-6 shrink-0 accent-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        {...resto}
      />
      <span>
        {/* El espacio va fuera del texto oculto: adentro se pierde al leerlo. */}
        {etiqueta} {deQue ? <span className="sr-only">{deQue}</span> : null}
      </span>
    </label>
  )
}
