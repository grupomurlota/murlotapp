/** Supabase corta cada respuesta en 1000 filas y no avisa («Max rows» de la Data API). */
export const FILAS_POR_PAGINA = 1000

/**
 * Lee todas las filas por páginas. La consulta debe traer un orden estable y único (por ejemplo,
 * `.order('id')`): sin él, entre página y página se repiten o se pierden filas.
 */
export async function leerTodo<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const todas: T[] = []
  for (;;) {
    const { data, error } = await pagina(todas.length, todas.length + FILAS_POR_PAGINA - 1)
    if (error) throw error
    const filas = (data ?? []) as T[]
    todas.push(...filas)
    if (filas.length < FILAS_POR_PAGINA) return todas
  }
}
