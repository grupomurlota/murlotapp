/** Borra de localStorage lo que empieza con alguno de los prefijos, menos esas llaves. */
export function borrarLocales(prefijos: readonly string[], menos: readonly string[] = []): void {
  try {
    const almacen = globalThis.localStorage
    if (!almacen) return
    const claves = Array.from({ length: almacen.length }, (_, i) => almacen.key(i) ?? '')
    for (const clave of claves) if (!menos.includes(clave) && prefijos.some((p) => clave.startsWith(p))) almacen.removeItem(clave)
  } catch {
    // Almacenamiento bloqueado: no hay nada que borrar.
  }
}
