/** «55 1234 5678» o «229 123 4567»: así se lee un número de México de 10 cifras, según su clave. */
export function telefonoLegible(telefono: string): string {
  return telefono.replace(/^(55|56|33|81)(\d{4})(\d{4})$|^(\d{3})(\d{3})(\d{4})$/, (_, a, b, c, d, e, f) => (a ? `${a} ${b} ${c}` : `${d} ${e} ${f}`))
}
