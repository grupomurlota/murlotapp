import { Fragment, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Cargando } from '../../components/Cargando'
import { cargarIngles, idiomaElegido, inglesListo, marcarEspacio, oirIdioma } from './idioma'

/**
 * Envuelve cada entrada del portal: lo de adentro se pinta en el idioma elegido. Al cambiarlo se vuelve a montar todo,
 * así ningún texto calculado antes se queda en el otro idioma. Si el inglés no se pudo descargar, se ve en español.
 */
export function EspacioIdioma({ children }: { children: ReactNode }) {
  const elegido = useSyncExternalStore(oirIdioma, idiomaElegido)
  const [, setIntentado] = useState(false)
  /** Vez en que se pidió y no llegó: al volver a elegir inglés se intenta otra vez. */
  const [fallo, setFallo] = useState(false)
  if (elegido === 'es' && fallo) setFallo(false)
  const espera = elegido === 'en' && !inglesListo() && !fallo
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
      () => vigente && setFallo(true),
    )
    return () => {
      vigente = false
    }
  }, [espera])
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
