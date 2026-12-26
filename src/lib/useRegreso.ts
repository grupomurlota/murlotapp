import { useState, type MouseEvent } from 'react'
import { generatePath, useLocation, useNavigate, useNavigationType, useParams } from 'react-router'
import { useManejoRuta, type Destino, type ManejoRuta } from './useTituloRuta'

interface Paso {
  key: string
  pathname: string
  manejo: Partial<ManejoRuta>
}

/** `saltada`: entre las dos hubo una pantalla más profunda; se llega con la liga y no con el historial. */
type Anterior = Paso & { saltada?: true }

interface Rastro {
  actual: Paso
  /** Pantalla anterior de cada entrada del historial, por su `location.key`. */
  anteriores: Record<string, Anterior | null>
}

/**
 * De dónde se llegó a `pathname` avanzando desde `de`. Si `de` es más profunda (Firmar → Informe) y se había entrado
 * por esta misma pantalla, cuenta lo que había antes de ella.
 */
function origenDe(de: Paso, pathname: string, anteriores: Rastro['anteriores']): Anterior | null {
  if (de.pathname === pathname) return null
  const entrada = de.pathname.startsWith(`${pathname}/`) ? anteriores[de.key] : null
  const antes = entrada?.pathname === pathname ? anteriores[entrada.key] : null
  return antes ? { ...antes, saltada: true } : de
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
    if (tipo === 'PUSH') anteriores = { ...anteriores, [key]: origenDe(de, pathname, anteriores) }
    else if (tipo === 'REPLACE') {
      const previa = anteriores[de.key] ?? null
      // Al guardar, el formulario se reemplaza por la lista desde donde se abrió: cuenta lo que había antes de ella.
      const antes = previa?.pathname === pathname ? anteriores[previa.key] : null
      anteriores = { ...anteriores, [key]: previa?.pathname !== pathname ? previa : antes ? { ...antes, saltada: true } : null }
    }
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
      if (anterior.saltada) return
      // Abrir en otra pestaña (Ctrl, ⌘ o Mayús) sigue siendo cosa del navegador.
      if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return
      evento.preventDefault()
      void navegar(-1)
    },
  }
}
