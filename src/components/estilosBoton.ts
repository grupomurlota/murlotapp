/**
 * - `primario`: yema con texto y borde yema-texto (8.8:1). Uno por pantalla: lo que toca hacer ahora.
 * - `secundario`: costal con texto y borde noche.
 * - `peligro`: costal con texto y borde rojo; abre una confirmación.
 * - `peligroSolido`: rojo con texto blanco (5.2:1). Solo dentro de una confirmación.
 * - `enlace`: texto subrayado con zona táctil de 48 px, para acciones de renglón.
 */
export type VarianteBoton = 'primario' | 'secundario' | 'peligro' | 'peligroSolido' | 'enlace'
export type TamanoBoton = 'normal' | 'captura'
/** Fondo sobre el que va: cambia el color del enlace y del foco. */
export type FondoBoton = 'costal' | 'pulpa' | 'noche'

const BASE =
  'inline-flex items-center gap-2 font-bold leading-tight [&>svg]:shrink-0 ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

const CAJA = 'justify-center border-2 px-4 py-2 text-center no-underline transition-colors'

const CLASES_CAJA: Record<Exclude<VarianteBoton, 'enlace'>, string> = {
  primario: 'border-yema-texto bg-yema text-yema-texto enabled:active:bg-yema-texto enabled:active:text-yema [a&]:active:bg-yema-texto [a&]:active:text-yema',
  secundario: 'border-noche bg-costal text-noche hover:bg-pulpa',
  peligro: 'border-error bg-costal text-error hover:bg-error hover:text-white',
  peligroSolido: 'border-error bg-error text-white hover:border-noche hover:bg-noche',
}

// #00679E sobre pulpa da 4.1:1; ahí el enlace va en noche (docs/05 §3).
const COLOR_ENLACE: Record<FondoBoton, string> = {
  costal: 'text-enlace hover:text-noche',
  pulpa: 'text-noche',
  noche: 'text-white',
}

const FOCO: Record<FondoBoton, string> = {
  costal: 'focus-visible:outline-tinta',
  pulpa: 'focus-visible:outline-tinta',
  noche: 'focus-visible:outline-white',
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
  /** Fondo sobre el que va (por omisión, costal). */
  sobre?: FondoBoton
}

export function clasesBoton({
  variante = 'primario',
  tamano = 'normal',
  ancho = false,
  sobre = 'costal',
  ocupado = false,
}: OpcionesBoton & { ocupado?: boolean } = {}): string {
  const aspecto =
    variante === 'enlace'
      ? `min-w-12 py-2 text-left underline underline-offset-4 ${COLOR_ENLACE[sobre]} ${ocupado ? 'cursor-progress' : ''}`
      : // Ocupado: noche con texto blanco (11.9:1) a toda opacidad, porque ahí se lee el avance.
        `${CAJA} ${ocupado ? 'cursor-progress border-noche bg-noche text-white' : CLASES_CAJA[variante]}`
  return [BASE, FOCO[sobre], aspecto, CLASES_TAMANO[tamano], ancho ? 'w-full' : ''].filter(Boolean).join(' ').trim()
}
