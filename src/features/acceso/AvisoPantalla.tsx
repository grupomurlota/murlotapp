import type { ReactNode } from 'react'
import { Icono, type NombreIcono } from '../../components/Icono'

interface Props {
  /** Mensaje principal, en Libre Franklin (no en letra de marcador: es un aviso, no un estado vacío). */
  mensaje: string
  detalle?: ReactNode
  /** Botones o enlaces. */
  acciones?: ReactNode
  icono?: NombreIcono
}

/** Aviso serio de pantalla completa (error, cuenta desactivada, sin rol): ícono + palabra. */
export function AvisoPantalla({ mensaje, detalle, acciones, icono = 'alertas' }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-start gap-2 text-lg font-semibold text-tinta">
        <Icono nombre={icono} className="mt-0.5 size-6 shrink-0 text-granate" />
        <span>{mensaje}</span>
      </p>
      {detalle ? <p className="text-base text-tinta-2">{detalle}</p> : null}
      {acciones ? <div className="flex flex-col gap-3">{acciones}</div> : null}
    </div>
  )
}
