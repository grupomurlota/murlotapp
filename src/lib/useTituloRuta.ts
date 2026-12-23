import { useMatches } from 'react-router'

/** Pantalla a la que regresa la flecha de la barra. */
export interface Destino {
  /** Ruta absoluta; puede llevar parámetros de la ruta actual («/centros/parvadas/:id»). */
  a: string
  /** Se lee «Volver a {nombre}». */
  nombre: string
}

/** Datos que cada ruta declara en `handle`. */
export interface ManejoRuta {
  titulo: string
  /** Pantalla interior: la barra cambia el sello por una flecha para volver y muestra el título. */
  volver?: Destino
  /** La pantalla dibuja su propio h1 (Hoy: la fecha; Red: el estado de la red). */
  tituloPropio?: boolean
  /** Sin barra inferior: durante una captura, abajo van Atrás y Siguiente. */
  sinBarra?: boolean
}

/** `handle` de la ruta más profunda que declare un título. */
export function useManejoRuta(): Partial<ManejoRuta> {
  const coincidencias = useMatches()
  for (let i = coincidencias.length - 1; i >= 0; i--) {
    const manejo = coincidencias[i].handle as Partial<ManejoRuta> | undefined
    if (manejo?.titulo) return manejo
  }
  return {}
}

/** Título de la ruta más profunda que declare `handle.titulo`. */
export function useTituloRuta(porDefecto = 'MurlotApp'): string {
  return useManejoRuta().titulo ?? porDefecto
}
