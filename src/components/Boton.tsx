import type { ButtonHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router'
import { clasesBoton, type OpcionesBoton } from './estilosBoton'

type PropsBoton = ButtonHTMLAttributes<HTMLButtonElement> & OpcionesBoton

/** Botón Trentera: primario (#00679E), secundario o peligro (granate). 48 px de alto; 56 px en captura. */
export function Boton({ variante, tamano, ancho, className = '', type = 'button', ...resto }: PropsBoton) {
  return <button type={type} className={`${clasesBoton({ variante, tamano, ancho })} ${className}`.trim()} {...resto} />
}

type PropsEnlace = LinkProps & OpcionesBoton

/** Enlace con aspecto de botón (para navegar, no para enviar). */
export function EnlaceBoton({ variante, tamano, ancho, className = '', ...resto }: PropsEnlace) {
  return <Link className={`${clasesBoton({ variante, tamano, ancho })} ${className}`.trim()} {...resto} />
}
