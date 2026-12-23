import { useState, type MouseEvent } from 'react'
import { generatePath, useLocation, useNavigate, useNavigationType, useParams } from 'react-router'
import { useManejoRuta, type Destino, type ManejoRuta } from './useTituloRuta'

interface Paso {
  key: string
  pathname: string
  manejo: Partial<ManejoRuta>
}

interface Rastro {
  actual: Paso
  /** Pantalla anterior de cada entrada del historial, por su `location.key`. */
  anteriores: Record<string, Paso | null>
}

export interface Regreso extends Destino {
  onClick: (evento: MouseEvent) => void
}

/**
 * Flecha para volver de una pantalla interior: regresa a la pantalla de donde se llegó, en el mismo
 * punto en que se dejó. Si no se sabe (la app se abrió ahí) o esa pantalla es más profunda (Editar
 * parvada → Parvada) o una captura, va a la que declara la ruta en `volver`.
 */
export function useRegreso(): Regreso | null {
  const { key, pathname } = useLocation()
  const tipo = useNavigationType()
  const params = useParams()
  const navegar = useNavigate()
  const manejo = useManejoRuta()
  const [rastro, setRastro] = useState<Rastro>({ actual: { key, pathname, manejo }, anteriores: {} })
  let { anteriores } = rastro
  if (rastro.actual.key !== key) {
    const de = rastro.actual
    if (tipo === 'PUSH') anteriores = { ...anteriores, [key]: de.pathname === pathname ? null : de }
    else if (tipo === 'REPLACE') anteriores = { ...anteriores, [key]: anteriores[de.key] ?? null }
    setRastro({ actual: { key, pathname, manejo }, anteriores })
  }
  if (!manejo.volver) return null

  const fijo: Destino = { a: generatePath(manejo.volver.a, params), nombre: manejo.volver.nombre }
  const anterior = anteriores[key]
  const vieneDeAdentro = anterior?.pathname.startsWith(`${pathname}/`) || anterior?.manejo.sinBarra
  if (!anterior?.manejo.titulo || vieneDeAdentro) return { ...fijo, onClick: () => undefined }
  return {
    a: anterior.pathname,
    nombre: anterior.pathname === fijo.a ? fijo.nombre : anterior.manejo.titulo,
    onClick: (evento) => {
      // Abrir en otra pestaña (Ctrl, ⌘ o Mayús) sigue siendo cosa del navegador.
      if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return
      evento.preventDefault()
      void navegar(-1)
    },
  }
}
