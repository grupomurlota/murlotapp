import { diaDeLaSemana, sumarDiasFecha } from './fechas'

/**
 * La semana del informe (RF-CEN-15): de sábado a viernes, y se entrega el sábado siguiente, el
 * «corte». La misma cuenta está en `public.corte_informe` (0030): si cambia una, cambia la otra.
 */

/** El sábado más reciente, contando `fecha`. */
export function corteDelInforme(fecha: string): string {
  return sumarDiasFecha(fecha, -((diaDeLaSemana(fecha) + 1) % 7))
}

export interface RangoInforme {
  /** Sábado en que empieza la semana del informe. */
  desde: string
  /** Viernes en que termina, un día antes del corte. */
  hasta: string
  anteriorDesde: string
  anteriorHasta: string
}

/** Los días que abarca el informe de un corte (un sábado) y los de la semana anterior. */
export function rangoDelInforme(corte: string): RangoInforme {
  return {
    desde: sumarDiasFecha(corte, -7),
    hasta: sumarDiasFecha(corte, -1),
    anteriorDesde: sumarDiasFecha(corte, -14),
    anteriorHasta: sumarDiasFecha(corte, -8),
  }
}
