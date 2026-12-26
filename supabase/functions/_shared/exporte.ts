/**
 * Reglas del exporte nocturno al Brain (docs/07: «Exporte nocturno al Brain», bloque 4).
 * Sin dependencias: lo usan la Edge Function `exporte-nocturno` (Deno) y las pruebas.
 *
 * - Solo vistas operativas del esquema public, en una lista cerrada. Nunca el esquema `finanzas`
 *   (caja chica, cotizaciones, costos) ni tablas de cuentas o auditoría (regla 1 de CLAUDE.md).
 * - Columnas que parezcan dinero se quitan aunque una vista las agregue en el futuro.
 * - Queda apagado salvo que EXPORTE_ACTIVO sea exactamente "true".
 */

export interface VistaExportable {
  /** Vista de public. */
  vista: string
  /** Pestaña de la hoja de cálculo. */
  pestana: string
  /** Columna de fecha para traer solo los últimos días (nula = todo). */
  columnaFecha: string | null
  /** Columnas que identifican cada fila: orden estable para leer por páginas. */
  orden: readonly string[]
}

/** SUPUESTO: últimos 35 días de lo diario y foto completa de lo que es estado actual. */
export const DIAS_EXPORTE = 35

export const VISTAS_EXPORTE: readonly VistaExportable[] = [
  { vista: 'v_capturas_rutina', pestana: 'Capturas', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_cumplimiento_rutinas', pestana: 'Cumplimiento', columnaFecha: 'fecha', orden: ['centro_id', 'fecha'] },
  { vista: 'v_indicadores_parvada_dia', pestana: 'Indicadores', columnaFecha: 'fecha', orden: ['parvada_id', 'fecha', 'codigo'] },
  { vista: 'v_alertas', pestana: 'Alertas', columnaFecha: 'fecha', orden: ['clave'] },
  { vista: 'v_aves_parvada', pestana: 'Aves', columnaFecha: null, orden: ['parvada_id'] },
  { vista: 'v_movimientos_parvada', pestana: 'Movimientos de parvada', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_vacunaciones', pestana: 'Vacunas', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_lotes_incubacion', pestana: 'Incubación', columnaFecha: null, orden: ['id'] },
  { vista: 'v_existencias', pestana: 'Existencias', columnaFecha: null, orden: ['centro_id', 'producto_clave', 'unidad_base'] },
  { vista: 'v_movimientos_inventario', pestana: 'Inventario', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_conteos_inventario', pestana: 'Conteos', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_salidas_vehiculo', pestana: 'Vehículos', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_entregas', pestana: 'Entregas', columnaFecha: 'fecha', orden: ['id'] },
  { vista: 'v_recepciones_acopio', pestana: 'Acopio', columnaFecha: 'fecha', orden: ['id'] },
]

const PROHIBIDO = /^(finanzas\.|auth\.|storage\.)|movimientos_caja|cotizacion|contrasena|auditoria|membresias|personas|visitas_centro/i
const COLUMNA_DINERO = /precio|monto|costo|importe|pago|factur|credito|utilidad|saldo/i

/** Revisa la lista: lanza si alguien agregó una vista prohibida. La función lo corre al empezar. */
export function revisarVistas(vistas: readonly VistaExportable[] = VISTAS_EXPORTE): void {
  for (const v of vistas) {
    if (!/^v_[a-z_]+$/.test(v.vista) || PROHIBIDO.test(v.vista)) throw new Error(`La vista ${v.vista} no se puede exportar.`)
  }
}

export function exporteActivo(valor: string | undefined): boolean {
  return valor === 'true'
}

function celda(v: unknown): string | number | boolean {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number' || typeof v === 'boolean') return v
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/**
 * Filas de la base → tabla para Sheets (encabezado + valores). Quita columnas de dinero y los
 * valores de capturas que parezcan dinero (dentro de `valores` jsonb).
 */
export function aTabla(filas: readonly Record<string, unknown>[]): (string | number | boolean)[][] {
  if (filas.length === 0) return [['Sin datos en el periodo']]
  const columnas = Object.keys(filas[0]!).filter((c) => !COLUMNA_DINERO.test(c))
  const limpiar = (v: unknown) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !COLUMNA_DINERO.test(k)))
    }
    return v
  }
  return [columnas, ...filas.map((f) => columnas.map((c) => celda(limpiar(f[c]))))]
}

/** Fecha desde la que se exporta (YYYY-MM-DD), contando hacia atrás desde hoy. */
export function desdeExporte(hoy: string, dias = DIAS_EXPORTE): string {
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a!, m! - 1, d! - dias)).toISOString().slice(0, 10)
}
