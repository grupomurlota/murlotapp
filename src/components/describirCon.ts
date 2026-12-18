/** ids que se pasan a `aria-describedby` (solo los que existen). */
export function describirCon(...ids: Array<string | false | null | undefined>): string | undefined {
  const lista = ids.filter((x): x is string => typeof x === 'string' && x.length > 0)
  return lista.length > 0 ? lista.join(' ') : undefined
}
