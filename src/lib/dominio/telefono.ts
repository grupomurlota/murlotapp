/**
 * Las 10 cifras de un número de México, escrito como sea: «(229) 123-4567», «+52 1 55 1234 5678», «044 55 1234 5678». Nulo si
 * no lo es: le faltan o le sobran cifras, es de otro país o trae letras, como una extensión.
 */
export function diezCifras(texto: string): string | null {
  // Al pegar un número copiado de los contactos pueden venir caracteres que no se ven.
  const limpio = texto.replace(/[\s\p{Cf}\p{Pd}().,/]/gu, '')
  return /^(?:(?:\+|00)?521?|01|04[45])?(\d{10})$/.exec(limpio)?.[1] ?? null
}

/** «55 1234 5678» o «229 123 4567»: así se lee un número de México de 10 cifras, según su clave. */
export function telefonoLegible(telefono: string): string {
  return telefono.replace(/^(55|56|33|81)(\d{4})(\d{4})$|^(\d{3})(\d{3})(\d{4})$/, (_, a, b, c, d, e, f) => (a ? `${a} ${b} ${c}` : `${d} ${e} ${f}`))
}
