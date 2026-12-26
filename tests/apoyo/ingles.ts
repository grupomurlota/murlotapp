import { cargarIngles, elegirIdioma, faltantes } from '../../src/lib/idioma/idioma'

/** Pone el portal en inglés antes de montar la app. Al terminar cada prueba: `enEspanol()`. */
export async function enIngles() {
  await cargarIngles()
  faltantes.clear()
  elegirIdioma('en')
}

export function enEspanol() {
  elegirIdioma('es')
}
