import { Fragment, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Cargando } from '../../components/Cargando'
import { cargarIngles, idiomaElegido, inglesListo, marcarEspacio, oirIdioma, vecesElegido } from './idioma'

/**
 * Envuelve cada entrada del portal: lo de adentro se pinta en el idioma elegido. Al cambiarlo se vuelve a montar todo,
 * así ningún texto calculado antes se queda en el otro idioma. Si el inglés no se pudo descargar, se ve en español.
 */
export function EspacioIdioma({ children }: { children: ReactNode }) {
  const vez = useSyncExternalStore(oirIdioma, vecesElegido)
  const elegido = idiomaElegido()
  const [, setIntentado] = useState(false)
  /** Vez en que se pidió y no llegó: al volver a elegir inglés se intenta otra vez. */
  const [fallo, setFallo] = useState<number | null>(null)
  const espera = elegido === 'en' && !inglesListo() && fallo !== vez
  const idioma = elegido === 'en' && inglesListo() ? 'en' : 'es'
  // Antes de pintar lo de adentro, no en un efecto: los hijos ya llaman a `t` en este mismo pase.
  marcarEspacio(true)
  useLayoutEffect(() => {
    marcarEspacio(true)
    return () => marcarEspacio(false)
  }, [])
  useEffect(() => {
    if (!espera) return
    let vigente = true
    cargarIngles().then(
      () => vigente && setIntentado(true),
      () => vigente && setFallo(vez),
    )
    return () => {
      vigente = false
    }
  }, [espera, vez])
  useLayoutEffect(() => {
    const raiz = document.documentElement
    const antes = raiz.lang
    raiz.lang = idioma === 'en' ? 'en' : 'es-MX'
    return () => {
      raiz.lang = antes
    }
  }, [idioma])
  return espera ? <Cargando pantallaCompleta /> : <Fragment key={idioma}>{children}</Fragment>
}
