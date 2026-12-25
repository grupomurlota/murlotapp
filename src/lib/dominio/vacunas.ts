import { sumarDiasFecha } from './fechas.ts'

/**
 * Reglas del calendario de vacunas que el celular repite sin señal (RF-CEN-09). Son las de `v_calendario_vacunas`
 * en la base: si cambia una, cambia la otra.
 */

/** Una dosis se aplaza a lo más estos días desde que se decide; con una fecha más lejana, la base no la aplaza. */
export const DIAS_MAXIMOS_PARA_APLAZAR = 180

/** ¿La base toma esa nueva fecha? */
export function seAplaza(nuevaFecha: string, fechaDecision: string): boolean {
  return nuevaFecha >= fechaDecision && nuevaFecha <= sumarDiasFecha(fechaDecision, DIAS_MAXIMOS_PARA_APLAZAR)
}

/** Cómo está una dosis sin aplicar que toca en `fecha`. */
export function estadoSinAplicar(fecha: string, hoy: string): 'sin_registro' | 'vencida' | 'hoy' | 'proxima' | 'futura' {
  if (fecha < sumarDiasFecha(hoy, -28)) return 'sin_registro'
  if (fecha < hoy) return 'vencida'
  if (fecha === hoy) return 'hoy'
  return fecha <= sumarDiasFecha(hoy, 7) ? 'proxima' : 'futura'
}
