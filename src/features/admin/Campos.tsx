import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Icono } from '../../components/Icono'

const CLASE_CONTROL =
  'min-h-12 w-full min-w-0 rounded-xl border-2 bg-white px-3 text-base text-tinta ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-boton disabled:opacity-60'

interface PropsMarco {
  id: string
  etiqueta: string
  ayuda?: string
  error?: string
  obligatorio?: boolean
  children: ReactNode
}

/** Etiqueta arriba, control y, abajo, la ayuda o el error (con ícono: el color nunca va solo). */
function MarcoCampo({ id, etiqueta, ayuda, error, obligatorio, children }: PropsMarco) {
  const mensaje = error ?? ayuda
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-semibold text-tinta">
        {etiqueta}
        {obligatorio ? <span className="font-normal text-tinta-2"> (obligatorio)</span> : null}
      </label>
      {children}
      {mensaje ? (
        <p id={`${id}-ayuda`} className={`text-base ${error ? 'font-semibold text-granate' : 'text-tinta-2'}`}>
          {error ? (
            <span className="inline-flex items-start gap-1.5">
              <Icono nombre="alertas" className="mt-0.5 size-5 shrink-0" />
              <span>{error}</span>
            </span>
          ) : (
            mensaje
          )}
        </p>
      ) : null}
    </div>
  )
}

interface PropsComunes {
  etiqueta: string
  ayuda?: string
  error?: string
  obligatorio?: boolean
}

function atributosAria(id: string, { ayuda, error }: PropsComunes) {
  return {
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || ayuda ? `${id}-ayuda` : undefined,
  } as const
}

type PropsTexto = PropsComunes & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>

export function CampoTexto({ etiqueta, ayuda, error, obligatorio, className = '', ...resto }: PropsTexto) {
  const id = useId()
  return (
    <MarcoCampo id={id} etiqueta={etiqueta} ayuda={ayuda} error={error} obligatorio={obligatorio}>
      <input
        id={id}
        className={`${CLASE_CONTROL} ${error ? 'border-granate' : 'border-tinta-2'} ${className}`.trim()}
        {...atributosAria(id, { etiqueta, ayuda, error })}
        {...resto}
      />
    </MarcoCampo>
  )
}

type PropsArea = PropsComunes & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'>

export function CampoTextoLargo({ etiqueta, ayuda, error, obligatorio, className = '', ...resto }: PropsArea) {
  const id = useId()
  return (
    <MarcoCampo id={id} etiqueta={etiqueta} ayuda={ayuda} error={error} obligatorio={obligatorio}>
      <textarea
        id={id}
        rows={3}
        className={`${CLASE_CONTROL} py-2 ${error ? 'border-granate' : 'border-tinta-2'} ${className}`.trim()}
        {...atributosAria(id, { etiqueta, ayuda, error })}
        {...resto}
      />
    </MarcoCampo>
  )
}

type PropsSelect = PropsComunes & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & { children: ReactNode }

export function CampoOpciones({ etiqueta, ayuda, error, obligatorio, className = '', children, ...resto }: PropsSelect) {
  const id = useId()
  return (
    <MarcoCampo id={id} etiqueta={etiqueta} ayuda={ayuda} error={error} obligatorio={obligatorio}>
      <select
        id={id}
        className={`${CLASE_CONTROL} ${error ? 'border-granate' : 'border-tinta-2'} ${className}`.trim()}
        {...atributosAria(id, { etiqueta, ayuda, error })}
        {...resto}
      >
        {children}
      </select>
    </MarcoCampo>
  )
}

interface PropsCasilla extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  etiqueta: string
}

/** Casilla de 48 px de alto con su etiqueta al lado (toda la fila es tocable). */
export function CampoCasilla({ etiqueta, ...resto }: PropsCasilla) {
  const id = useId()
  return (
    <div className="flex min-h-12 items-center gap-3">
      <input id={id} type="checkbox" className="size-6 shrink-0 accent-boton" {...resto} />
      <label htmlFor={id} className="text-base font-semibold text-tinta">
        {etiqueta}
      </label>
    </div>
  )
}
