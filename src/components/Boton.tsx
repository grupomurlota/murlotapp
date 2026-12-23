import type { ButtonHTMLAttributes, MouseEvent, Ref } from 'react'
import { Link, type LinkProps } from 'react-router'
import { clasesBoton, type OpcionesBoton } from './estilosBoton'
import { Giro } from './Giro'

type PropsBoton = ButtonHTMLAttributes<HTMLButtonElement> &
  OpcionesBoton & {
    /**
     * Está trabajando: fondo noche, aro que gira y `aria-busy`. Un segundo toque no hace nada, pero
     * el botón no se deshabilita, así que no pierde el foco.
     */
    ocupado?: boolean
    /** Texto mientras está ocupado («Guardando…»). Sin él se queda el de siempre. */
    textoOcupado?: string
    ref?: Ref<HTMLButtonElement>
  }

/** Botón del aspecto Costal (docs/05 §3). 48 px de alto; 56 px en captura. Un solo `primario` por pantalla. */
export function Boton({
  variante,
  tamano,
  ancho,
  sobre,
  ocupado = false,
  textoOcupado,
  className = '',
  type = 'button',
  disabled,
  onClick,
  children,
  ...resto
}: PropsBoton) {
  const alTocar = (e: MouseEvent<HTMLButtonElement>) => {
    if (ocupado) {
      // También detiene el envío del formulario (con el dedo o con Enter).
      e.preventDefault()
      e.stopPropagation()
      return
    }
    onClick?.(e)
  }
  return (
    <button
      {...resto}
      type={type}
      disabled={ocupado ? false : disabled}
      {...(ocupado ? { 'aria-busy': true, 'aria-disabled': true } : null)}
      onClick={alTocar}
      className={`${clasesBoton({ variante, tamano, ancho, sobre, ocupado })} ${className}`.trim()}
    >
      {ocupado ? <Giro /> : null}
      {ocupado && textoOcupado ? textoOcupado : children}
    </button>
  )
}

type PropsEnlace = LinkProps & OpcionesBoton

/** Enlace con aspecto de botón (para navegar, no para enviar). */
export function EnlaceBoton({ variante, tamano, ancho, sobre, className = '', ...resto }: PropsEnlace) {
  return <Link className={`${clasesBoton({ variante, tamano, ancho, sobre })} ${className}`.trim()} {...resto} />
}
