import { useId, useState, type InputHTMLAttributes, type Ref } from 'react'
import { Icono } from '../../components/Icono'
import { MarcoCampo } from '../../components/MarcoCampo'
import { clasesCampo, describirCampo } from '../../components/estilosCampo'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'required' | 'aria-invalid' | 'aria-describedby'> {
  etiqueta: string
  ayuda?: string
  error?: string
  ref?: Ref<HTMLInputElement>
}

/** Campo de contraseña con el botón «Mostrar» u «Ocultar» adentro, a la derecha. */
export function CampoContrasena({ etiqueta, ayuda, error, id, className = '', ref, ...resto }: Props) {
  const idAuto = useId()
  const idCampo = id ?? idAuto
  const [visible, setVisible] = useState(false)
  const errores = error ? [error] : []
  return (
    <MarcoCampo id={idCampo} etiqueta={etiqueta} obligatorio ayuda={ayuda} errores={errores}>
      <div className="relative">
        <input
          {...resto}
          ref={ref}
          id={idCampo}
          type={visible ? 'text' : 'password'}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-required
          aria-invalid={errores.length > 0 || undefined}
          aria-describedby={describirCampo(idCampo, { ayuda, errores })}
          // Edge pone su propio ojo: se quita para no tener dos.
          className={`${clasesCampo({ conError: errores.length > 0 })} pr-32! [&::-ms-reveal]:hidden ${className}`.trim()}
        />
        {/* Sin `aria-pressed`: lo que cambia es la palabra. */}
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-controls={idCampo}
          className="absolute inset-y-0.5 right-0.5 inline-flex min-w-12 items-center justify-center gap-1.5 rounded-sm px-3 text-base font-bold text-enlace underline underline-offset-4 hover:text-noche focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta"
        >
          <Icono nombre={visible ? 'ocultar' : 'ver'} className="size-5 shrink-0" />
          <span>
            {/* El nombre distingue los botones cuando hay dos campos. El espacio va fuera del texto oculto. */}
            {visible ? 'Ocultar' : 'Mostrar'} <span className="sr-only">{etiqueta.toLocaleLowerCase('es-MX')}</span>
          </span>
        </button>
      </div>
    </MarcoCampo>
  )
}
