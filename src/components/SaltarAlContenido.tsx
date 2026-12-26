import { t } from '../lib/idioma/idioma'

/** Enlace para saltar la navegación con teclado o lector de pantalla. */
export function SaltarAlContenido() {
  return (
    <a
      href="#contenido"
      className="sr-only bg-noche px-4 py-3 font-bold text-white focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:px-4 focus:py-3 focus-visible:outline-3 focus-visible:-outline-offset-6 focus-visible:outline-white"
    >
      {t('Saltar al contenido')}
    </a>
  )
}
