import type { ReactNode } from 'react'
import { Icono, type NombreIcono } from '../../components/Icono'

interface Props {
  /** Mensaje principal, en Libre Franklin (no en letra de marcador: es un aviso, no un estado vacío). */
  mensaje: string
  detalle?: ReactNode
  /** Botones o enlaces. */
  acciones?: ReactNode
  icono?: NombreIcono
  /** `error`: algo falló o está cerrado. Si solo hay que esperar o pedir algo, neutro. */
  tono?: 'error' | 'neutro'
}

/** Aviso serio de pantalla completa (error, cuenta desactivada, sin rol): ícono + palabra. */
export function AvisoPantalla({ mensaje, detalle, acciones, icono = 'alertas', tono = 'error' }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-3 border-t-4 border-noche pt-4 leading-snug">
        <Icono nombre={icono} className={`size-7 shrink-0 ${tono === 'error' ? 'text-error' : 'text-noche'}`} />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-lg font-bold text-tinta">{mensaje}</p>
          {detalle ? <p className="text-lg text-tinta-2">{detalle}</p> : null}
        </div>
      </div>
      {acciones ? <div className="flex flex-col gap-3">{acciones}</div> : null}
    </div>
  )
}
