import { sumarDiasFecha } from './fechas'

/**
 * SUPUESTO: hora del día siguiente (en México) desde la que algo ya se capturó tarde. El margen cubre a quien
 * empieza de noche y termina pasada la medianoche.
 */
const HORA_LIMITE = '04:00:00'

/**
 * ¿Lo de `fecha` (`AAAA-MM-DD`) se capturó después de su día? `capturadoEn` es la hora de la primera captura, no la
 * de la última corrección ni la de llegada al servidor. La misma regla está en la base (`es_captura_tardia`): si
 * cambia una, cambia la otra.
 */
export function esCapturaTardia(fecha: string, capturadoEn: string): boolean {
  // México va en −06:00 todo el año.
  return Date.parse(capturadoEn) >= Date.parse(`${sumarDiasFecha(fecha, 1)}T${HORA_LIMITE}-06:00`)
}
