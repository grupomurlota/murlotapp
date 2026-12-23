import { describirCon } from './describirCon'
import type { TamanoBoton } from './estilosBoton'

/** `captura`: 56 px y 18 px (Centros). `normal`: 48 px y 16 px (Mando y acceso). */
export type TamanoCampo = TamanoBoton

export const CLASES_ETIQUETA: Record<TamanoCampo, string> = {
  normal: 'text-base font-bold leading-snug',
  captura: 'text-lg font-bold leading-snug',
}

export const CLASES_AYUDA: Record<TamanoCampo, string> = {
  normal: 'text-base text-tinta-2',
  captura: 'text-lg leading-snug text-tinta-2',
}

/** Clases de un cuadro (input, select o textarea): fondo blanco, 6 px y foco de 3 px. */
export function clasesCampo({ tamano = 'captura', conError = false }: { tamano?: TamanoCampo; conError?: boolean } = {}): string {
  return [
    'w-full min-w-0 scroll-mt-36 scroll-mb-24 rounded-md border-2 bg-white px-3 py-2 text-tinta',
    'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta',
    'disabled:cursor-not-allowed disabled:bg-costal disabled:text-tinta-2',
    tamano === 'captura' ? 'min-h-14 text-lg' : 'min-h-12 text-base',
    conError ? 'border-error' : 'border-tinta-2',
  ].join(' ')
}

export interface MensajesCampo {
  ayuda?: string
  errores?: string[]
  avisos?: string[]
}

/** `aria-describedby` de un control dentro de `MarcoCampo` (mismos ids). */
export function describirCampo(id: string, { ayuda, errores = [], avisos = [] }: MensajesCampo, ...antes: Array<string | false | null>): string | undefined {
  return describirCon(...antes, ayuda && `${id}-ayuda`, errores.length > 0 && `${id}-error`, avisos.length > 0 && `${id}-aviso`)
}
