import type { InputHTMLAttributes, Ref } from 'react'
import { MarcoCampo } from './MarcoCampo'
import { clasesCampo, describirCampo, type MensajesCampo, type TamanoCampo } from './estilosCampo'

export type TipoCampoTexto = 'texto' | 'fecha' | 'hora' | 'monto' | 'correo' | 'busqueda' | 'multilinea'

type AtributosNativos = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type' | 'value' | 'onChange' | 'required' | 'aria-describedby' | 'aria-invalid'>

interface Props extends AtributosNativos, MensajesCampo {
  /** id del control (el foco va aquí si hay un error). */
  id: string
  etiqueta: string
  tipo?: TipoCampoTexto
  /** Lo que escribió la persona, tal cual. */
  valor: string
  onCambio: (valor: string) => void
  /** Sin esto, la etiqueta dice «(opcional)». */
  obligatorio?: boolean
  tamano?: TamanoCampo
  /** Renglones a la vista (solo `multilinea`). */
  renglones?: number
  ref?: Ref<HTMLInputElement | HTMLTextAreaElement>
}

const TIPO_NATIVO: Record<Exclude<TipoCampoTexto, 'multilinea'>, string> = {
  texto: 'text',
  fecha: 'date',
  hora: 'time',
  // Texto con teclado de números: `number` borra lo que no entiende («1,250»).
  monto: 'text',
  correo: 'email',
  busqueda: 'search',
}

/**
 * Campo de texto, fecha, hora, monto o varios renglones. La ayuda y los errores quedan ligados al
 * control (`aria-describedby`). Acepta además los atributos nativos (`max`, `autoComplete`, `maxLength`…).
 */
export function CampoTexto({
  id,
  etiqueta,
  tipo = 'texto',
  valor,
  onCambio,
  obligatorio,
  tamano = 'captura',
  renglones = 3,
  ayuda,
  errores = [],
  avisos = [],
  className = '',
  ref,
  ...nativos
}: Props) {
  const conError = errores.length > 0
  const comunes = {
    ...nativos,
    id,
    value: valor,
    'aria-required': obligatorio || undefined,
    'aria-invalid': conError || undefined,
    'aria-describedby': describirCampo(id, { ayuda, errores, avisos }),
  }
  const clases = `${clasesCampo({ tamano, conError })} ${className}`.trim()
  return (
    <MarcoCampo id={id} etiqueta={etiqueta} obligatorio={obligatorio} tamano={tamano} ayuda={ayuda} errores={errores} avisos={avisos}>
      {tipo === 'multilinea' ? (
        <textarea
          {...(comunes as object)}
          ref={ref as Ref<HTMLTextAreaElement>}
          rows={renglones}
          onChange={(e) => onCambio(e.target.value)}
          className={clases}
        />
      ) : tipo === 'monto' ? (
        <div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xl font-bold text-tinta-2">
            $
          </span>
          <input
            inputMode="decimal"
            autoComplete="off"
            {...comunes}
            ref={ref as Ref<HTMLInputElement>}
            type="text"
            onChange={(e) => onCambio(e.target.value)}
            className={`${clases} pl-8!`}
          />
        </div>
      ) : (
        <input
          {...comunes}
          ref={ref as Ref<HTMLInputElement>}
          type={TIPO_NATIVO[tipo]}
          onChange={(e) => onCambio(e.target.value)}
          // Con letra grande en pantalla angosta, el calendario del celular tapaba el final del año.
          className={tipo === 'fecha' ? `${clases} px-[min(0.75rem,12px)]! ${tamano === 'captura' ? 'text-[min(1.125rem,9vw)]!' : 'text-[min(1rem,9vw)]!'}` : clases}
        />
      )}
    </MarcoCampo>
  )
}
