import { useCallback, useId, useState } from 'react'

/** Estado de «Qué es esto»: abierto o cerrado, y el id del texto que muestra. */
export interface ControlExplicacionDemo {
  abierto: boolean
  id: string
  alternar: () => void
  cerrar: () => void
}

export function useExplicacionDemo(): ControlExplicacionDemo {
  const [abierto, setAbierto] = useState(false)
  const id = useId()
  const alternar = useCallback(() => setAbierto((a) => !a), [])
  const cerrar = useCallback(() => setAbierto(false), [])
  return { abierto, id, alternar, cerrar }
}
