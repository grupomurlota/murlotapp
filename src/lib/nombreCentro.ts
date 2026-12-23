/**
 * Los centros se escriben «CIIDENNA Veranda» (docs/05 §3). El nombre se guarda corto («Veranda»); si
 * alguien lo dio de alta con «CIIDENNA» o «Centro» al inicio, se deja como está para no repetirlo.
 */
export function nombreCentro(nombre: string): string {
  const limpio = nombre.trim()
  return /^(ciidenna|centro)\b/i.test(limpio) ? limpio : `CIIDENNA ${limpio}`
}
