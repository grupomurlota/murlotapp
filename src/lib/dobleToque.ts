/**
 * Doble toque: al cambiar de paso, el botón nuevo queda en el mismo lugar que el anterior y el segundo
 * toque le caería encima. Durante un momento después del cambio, ese toque no cuenta.
 *
 * SUPUESTO: medio segundo. Un doble toque sin querer tarda de 0.1 a 0.3 s; leer el paso, más.
 */
export const dobleToque = { espera: 500 }

/** ¿Pasó tan poco desde el cambio (`performance.now()`) que el toque era para lo que había antes? */
export function esDobleToque(cambio: number): boolean {
  return performance.now() - cambio < dobleToque.espera
}
