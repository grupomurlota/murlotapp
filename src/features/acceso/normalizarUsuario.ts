/** Dominio interno para quien no tiene correo: `maria.veranda` → `maria.veranda@equipo.grupomurlota.com`. */
export const DOMINIO_USUARIOS = 'equipo.grupomurlota.com'

/**
 * Convierte lo que la persona escribió en el correo con el que entra.
 * Recorta, pasa a minúsculas y, si no lleva @, añade @equipo.grupomurlota.com.
 * SUPUESTO: también quita los espacios intermedios (los teclados del celular a veces los agregan;
 * un correo nunca lleva espacios).
 */
export function normalizarUsuario(texto: string): string {
  const limpio = (texto ?? '').replace(/\s+/g, '').toLowerCase()
  if (limpio === '') return ''
  return limpio.includes('@') ? limpio : `${limpio}@${DOMINIO_USUARIOS}`
}
