/** El orden en que salen los avisos de Hoy: el mismo de esta lista, siempre después de los de error. */
export const ORDEN_AVISOS = ['vacunas', 'incubacion', 'informe', 'dias_anteriores', 'conteo', 'revisar', 'pendientes'] as const

export type IdAviso = (typeof ORDEN_AVISOS)[number]
