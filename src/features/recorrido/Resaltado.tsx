interface Props {
  /** Nombre de lo señalado (atributo `data-recorrido`), o nulo si el paso no señala nada. */
  ancla: string | null
  /** Dónde está en la ventana. Nulo: todo queda bajo el velo. */
  rect: DOMRect | null
  alTocarHueco: () => void
}

/**
 * Velo noche con un hueco sobre lo señalado. El velo y el hueco reciben el toque: lo de abajo se ve,
 * pero no se usa.
 */
export function Resaltado({ ancla, rect, alTocarHueco }: Props) {
  return (
    <div data-resalta={ancla ?? ''} aria-hidden="true">
      {rect ? (
        <>
          <div className="fixed inset-x-0 top-0 z-40 bg-noche/82" style={{ height: Math.max(0, rect.top) }} />
          <div
            className="fixed left-0 z-40 bg-noche/82"
            style={{ top: rect.top, height: rect.height, width: Math.max(0, rect.left) }}
          />
          <div
            className="fixed right-0 z-40 bg-noche/82"
            style={{ top: rect.top, height: rect.height, left: rect.right }}
          />
          <div className="fixed inset-x-0 bottom-0 z-40 bg-noche/90" style={{ top: rect.bottom }} />
          {/* El marco va por fuera: así se distingue también sobre un fondo noche. */}
          <div
            data-hueco
            onClick={alTocarHueco}
            className="fixed z-40 outline-3 outline-costal"
            style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
          />
        </>
      ) : (
        <div className="fixed inset-0 z-40 bg-noche/90" />
      )}
    </div>
  )
}
