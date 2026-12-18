interface Props {
  texto?: string
  /** Ocupa toda la pantalla (al abrir la app). */
  pantallaCompleta?: boolean
}

export function Cargando({ texto = 'Cargando…', pantallaCompleta = false }: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 p-8 text-tinta-2 ${pantallaCompleta ? 'min-h-dvh' : ''}`}
    >
      {/* Con «reducir movimiento» el aro queda quieto; el texto dice que está cargando. */}
      <span className="size-10 animate-spin rounded-full motion-reduce:animate-none border-4 border-pulpa border-t-boton" aria-hidden="true" />
      <span className="text-base">{texto}</span>
    </div>
  )
}
