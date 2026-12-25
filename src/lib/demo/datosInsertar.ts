/**
 * Inserción en lotes para los datos INVENTADOS de la demostración: cada lote va en un solo parámetro
 * JSON, así que cargar meses de historial cuesta casi lo mismo que cargar unos días.
 */
import type { ContextoDemo } from './datos'

type Db = ContextoDemo['db']

/**
 * Inserta filas con `columnas` como `[nombre, tipo SQL]`. Los nombres y los tipos son constantes del
 * código; los valores viajan como parámetro. `conflicto`: qué hacer si la fila ya existe.
 */
export async function insertarFilas(
  db: Db,
  tabla: string,
  columnas: readonly (readonly [nombre: string, tipo: string])[],
  filas: readonly Record<string, unknown>[],
  conflicto = 'on conflict do nothing',
  lote = 400,
): Promise<void> {
  const nombres = columnas.map(([c]) => c).join(', ')
  const sql = `insert into ${tabla} (${nombres})
    select ${nombres} from jsonb_to_recordset($1::jsonb) as x (${columnas.map(([c, tipo]) => `${c} ${tipo}`).join(', ')})
    ${conflicto}`
  for (let inicio = 0; inicio < filas.length; inicio += lote) {
    await db.query(sql, [JSON.stringify(filas.slice(inicio, inicio + lote))])
  }
}
