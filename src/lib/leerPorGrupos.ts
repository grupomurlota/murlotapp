import { leerTodo } from '../../supabase/functions/_shared/paginas'

/** Los ids viajan en la dirección de la consulta: con 100 caben de sobra. */
const IDS_POR_GRUPO = 100

/** Lee todas las filas de una lista de ids (`.in(columna, ids)`), por grupos y por páginas. El orden vale solo dentro de cada grupo. */
export async function leerPorGrupos<T>(
  ids: readonly string[],
  pagina: (ids: string[], desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const grupos = Array.from({ length: Math.ceil(ids.length / IDS_POR_GRUPO) }, (_, i) => ids.slice(i * IDS_POR_GRUPO, (i + 1) * IDS_POR_GRUPO))
  return (await Promise.all(grupos.map((grupo) => leerTodo<T>((de, a) => pagina(grupo, de, a))))).flat()
}
