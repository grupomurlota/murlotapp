import { useEffect, useRef } from 'react'
import { elegirIdioma, idiomaActual } from '../../lib/idioma/idioma'

/** Se acaba de tocar: la pantalla se vuelve a montar en el otro idioma y el foco debe seguir en el botón. */
let recienTocado = false

/**
 * Cambia el portal entre español e inglés. Siempre dice el otro idioma en ese idioma, para que lo encuentre quien no lee
 * el de la pantalla. Va en Cuenta, al final de Inicio y en las pantallas de antes de entrar.
 */
export function CambiarIdioma({ className = '' }: { className?: string }) {
  const boton = useRef<HTMLButtonElement>(null)
  const otro = idiomaActual() === 'en' ? 'es' : 'en'
  useEffect(() => {
    if (recienTocado) boton.current?.focus()
    recienTocado = false
  }, [])
  return (
    <button
      ref={boton}
      type="button"
      lang={otro === 'en' ? 'en' : 'es-MX'}
      onClick={() => {
        recienTocado = true
        elegirIdioma(otro)
      }}
      className={`inline-flex min-h-12 items-center self-start text-lg font-bold text-enlace underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta ${className}`}
    >
      {otro === 'en' ? 'View in English' : 'Ver en español'}
    </button>
  )
}
