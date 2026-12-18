export type VarianteBoton = 'primario' | 'secundario' | 'peligro'
export type TamanoBoton = 'normal' | 'captura'

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-xl px-5 font-semibold no-underline transition-colors ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

const CLASES_VARIANTE: Record<VarianteBoton, string> = {
  // #00679E con texto blanco: contraste 6.1:1
  primario: 'bg-boton text-white hover:bg-noche',
  // En hover, texto noche sobre pulpa (8:1); azul botón sobre pulpa daría 4.1:1.
  secundario: 'border-2 border-boton bg-costal text-boton hover:bg-pulpa hover:text-noche',
  // Granate #8A2E24 con texto blanco
  peligro: 'bg-granate text-white hover:bg-[#6f241c]',
}

const CLASES_TAMANO: Record<TamanoBoton, string> = {
  // 48 px: zona táctil mínima
  normal: 'min-h-12 text-base',
  // 56 px y texto de 18 px: pantallas de captura en campo
  captura: 'min-h-14 text-lg',
}

export interface OpcionesBoton {
  variante?: VarianteBoton
  tamano?: TamanoBoton
  /** Ocupa todo el ancho disponible. */
  ancho?: boolean
}

export function clasesBoton({ variante = 'primario', tamano = 'normal', ancho = false }: OpcionesBoton = {}): string {
  return [BASE, CLASES_VARIANTE[variante], CLASES_TAMANO[tamano], ancho ? 'w-full' : ''].join(' ').trim()
}
