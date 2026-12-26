/** Bandeja de avisos (RF-AVI-01). La calcula la base (`mis_avisos`, 0035); aquí solo se separa lo nuevo de lo ya visto. */

export interface AvisoApp {
  /** No cambia mientras sea el mismo asunto. */
  id: string
  tipo: string
  critico: boolean
  titulo: string
  detalle: string
  centro_id: string | null
  centro: string | null
  /** Cuándo lo supo la base (ISO), no el día al que se refiere. */
  fecha: string
  /** Pantalla de la app a la que lleva. */
  ruta: string
}

export interface Bandeja {
  /** Hora de la base al calcularla. Es lo que se marca como visto: lo que llegue después sigue siendo nuevo. */
  calculado_en: string
  visto_hasta: string | null
  /** Temas que no se pudieron leer. */
  faltaron: string[]
  avisos: AvisoApp[]
}

/** La marca más reciente: la de la base o la que este aparato todavía no le manda. */
export function masReciente(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a || !b) return a ?? b ?? null
  return Date.parse(a) >= Date.parse(b) ? a : b
}

/** Sin marca, todo es nuevo. */
export const esNuevo = (aviso: Pick<AvisoApp, 'fecha'>, visto: string | null) => !visto || Date.parse(aviso.fecha) > Date.parse(visto)
