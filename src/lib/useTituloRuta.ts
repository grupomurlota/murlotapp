import { useMatches } from 'react-router'

/** Datos que cada ruta declara en `handle`. */
export interface ManejoRuta {
  titulo: string
}

/** Título de la ruta más profunda que declare `handle.titulo`. */
export function useTituloRuta(porDefecto = 'MurlotApp'): string {
  const coincidencias = useMatches()
  for (let i = coincidencias.length - 1; i >= 0; i--) {
    const manejo = coincidencias[i].handle as Partial<ManejoRuta> | undefined
    if (manejo?.titulo) return manejo.titulo
  }
  return porDefecto
}
