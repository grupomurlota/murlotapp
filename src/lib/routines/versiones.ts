/** Lo que hace falta de una versión para saber qué días vale (`vigente_desde` y `anterior_id`, migración 0050). */
export interface VersionPlantilla {
  id: string
  vigente: boolean
  /** Primer día (`AAAA-MM-DD`) en que se usa. Vacía o ausente = desde siempre. */
  vigente_desde?: string | null
  /** La versión que se usaba antes. */
  anterior_id?: string | null
}

/**
 * La versión de cada rutina que se usa ese día, marcada como vigente. Parte de la vigente y retrocede mientras todavía
 * no empieza: así un cambio de días o de centros nunca mueve lo que ya pasó. Necesita todas las versiones; si falta la
 * anterior, o la base todavía no tiene las columnas, da la vigente.
 */
export function plantillasDelDia<P extends VersionPlantilla>(todas: readonly P[], fecha: string): P[] {
  const porId = new Map(todas.map((p) => [p.id, p]))
  return todas
    .filter((p) => p.vigente)
    .map((vigente) => {
      let version = vigente
      while (version.vigente_desde && version.vigente_desde > fecha) {
        const anterior = version.anterior_id ? porId.get(version.anterior_id) : undefined
        if (!anterior) break
        version = anterior
      }
      return version === vigente ? vigente : { ...version, vigente: true }
    })
}
