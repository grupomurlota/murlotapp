/** Enlace para saltar la navegación con teclado o lector de pantalla. */
export function SaltarAlContenido() {
  return (
    <a
      href="#contenido"
      className="sr-only rounded-xl bg-tinta px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50"
    >
      Saltar al contenido
    </a>
  )
}
