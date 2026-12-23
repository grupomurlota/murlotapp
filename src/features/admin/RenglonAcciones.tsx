import type { ReactNode } from 'react'
import { SinCortar } from '../../components/SinCortar'

interface Props {
  titulo: string
  detalle?: ReactNode
  /** Estado junto al título («Inactiva»). */
  estado?: ReactNode
  /** Botones del renglón. En pantallas angostas bajan a su propia línea si no caben. */
  acciones: ReactNode
  /** Esconde los botones sin quitarlos: así el foco puede volver a ellos al cerrar lo que abrieron. */
  sinAcciones?: boolean
  /** Lo que se abre debajo: un formulario o una confirmación. */
  children?: ReactNode
}

/** Renglón con más de una acción propia. `FilaLista` es para los que se tocan completos. */
export function RenglonAcciones({ titulo, detalle, estado, acciones, sinAcciones = false, children }: Props) {
  return (
    <li className="border-t-2 border-linea py-2">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6">
        <div className="min-w-0 flex-1 basis-44 py-1">
          <div className="flex flex-col items-start gap-x-3 sm:flex-row sm:flex-wrap sm:items-center">
            <p className="text-lg font-bold leading-tight wrap-anywhere">
              <SinCortar>{titulo}</SinCortar>
            </p>
            {estado}
          </div>
          {detalle ? <p className="text-base leading-snug text-tinta-2 wrap-anywhere">{detalle}</p> : null}
        </div>
        <div hidden={sinAcciones} className="flex shrink-0 gap-x-6">
          {acciones}
        </div>
      </div>
      {children ? <div className="pt-2 pb-3">{children}</div> : null}
    </li>
  )
}
