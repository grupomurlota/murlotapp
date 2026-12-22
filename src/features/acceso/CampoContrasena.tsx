import { useId, useState, type InputHTMLAttributes } from 'react'
import { Icono } from '../../components/Icono'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  etiqueta: string
  /** Texto de ayuda o error bajo el campo. */
  ayuda?: string
  error?: string
}

/** Campo de contraseña con botón "Mostrar" / "Ocultar". */
export function CampoContrasena({ etiqueta, ayuda, error, id, className = '', ...resto }: Props) {
  const idAuto = useId()
  const idCampo = id ?? idAuto
  const idAyuda = `${idCampo}-ayuda`
  const [visible, setVisible] = useState(false)
  const mensaje = error ?? ayuda
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={idCampo} className="text-base font-semibold text-tinta">
        {etiqueta}
      </label>
      <div className="flex items-stretch gap-2">
        <input
          id={idCampo}
          type={visible ? 'text' : 'password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={mensaje ? idAyuda : undefined}
          className={`min-h-12 w-full min-w-0 rounded-xl border-2 bg-white px-3 text-lg text-tinta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-boton ${
            error ? 'border-granate' : 'border-tinta-2'
          } ${className}`.trim()}
          {...resto}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-controls={idCampo}
          className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-boton bg-costal px-3 font-semibold text-boton hover:bg-pulpa hover:text-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          <Icono nombre={visible ? 'ocultar' : 'ver'} className="size-5" />
          <span>{visible ? 'Ocultar' : 'Mostrar'}</span>
        </button>
      </div>
      {mensaje ? (
        <p id={idAyuda} className={`text-base ${error ? 'font-semibold text-granate' : 'text-tinta-2'}`}>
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
