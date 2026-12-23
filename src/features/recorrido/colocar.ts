/** Px entre la tarjeta y lo señalado, y entre la tarjeta y la orilla de la ventana. */
export const SEPARACION = 12
/** Con menos alto que esto no se alcanza a leer: la tarjeta sale al centro, sin señalar nada. */
export const ALTO_MINIMO_TARJETA = 200

export interface Colocacion {
  lugar: 'abajo' | 'arriba' | 'centro'
  /** En px. */
  altoMaximo: number
  /** Hay que subir lo señalado hasta debajo de la barra y volver a preguntar con `yaMovida`. */
  mover: boolean
  conHueco: boolean
}

interface Medidas {
  rect: { top: number; bottom: number } | null
  altoVentana: number
  altoTarjeta: number
  yaMovida: boolean
}

/**
 * Dónde va la tarjeta para no tapar lo señalado: abajo si cabe; si no, arriba; si no, del lado con
 * más lugar y con el alto limitado. La tarjeta se pega a la orilla después de la zona segura del
 * celular, así que `rect` y `altoVentana` se miden desde ahí: `rect` sin la zona de arriba y
 * `altoVentana` sin ninguna de las dos.
 */
export function colocar({ rect, altoVentana, altoTarjeta, yaMovida }: Medidas): Colocacion {
  const alCentro: Colocacion = {
    lugar: 'centro',
    altoMaximo: altoVentana - 2 * SEPARACION,
    mover: false,
    conHueco: false,
  }
  if (!rect) return alCentro

  const libreAbajo = altoVentana - rect.bottom - 2 * SEPARACION
  const libreArriba = rect.top - 2 * SEPARACION
  const abajo: Colocacion = { lugar: 'abajo', altoMaximo: libreAbajo, mover: false, conHueco: true }
  const arriba: Colocacion = { lugar: 'arriba', altoMaximo: libreArriba, mover: false, conHueco: true }

  if (altoTarjeta <= libreAbajo) return abajo
  if (altoTarjeta <= libreArriba) return arriba

  const mayor = libreAbajo >= libreArriba ? abajo : arriba
  if (!yaMovida) return { ...mayor, altoMaximo: Math.max(0, mayor.altoMaximo), mover: true }
  return mayor.altoMaximo >= ALTO_MINIMO_TARJETA ? mayor : alCentro
}
