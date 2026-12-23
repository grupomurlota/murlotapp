import { Insignia } from '../../components/Insignia'

interface Props {
  activo: boolean
  /** Palabras a mostrar; por omisión «Activo» e «Inactivo». */
  textoActivo?: string
  textoInactivo?: string
}

/** Estado activo o inactivo. Inactivo no es un error: círculo vacío y texto neutro, sin tache. */
export function InsigniaActivo({ activo, textoActivo = 'Activo', textoInactivo = 'Inactivo' }: Props) {
  if (activo) return <Insignia estado="completo" texto={textoActivo} />
  return (
    <span className="inline-flex items-center gap-1.5 text-base font-bold leading-snug text-tinta-2">
      <span aria-hidden="true" className="m-0.5 size-4 shrink-0 rounded-full border-2 border-current" />
      <span>{textoInactivo}</span>
    </span>
  )
}
