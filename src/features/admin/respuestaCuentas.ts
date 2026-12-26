export type Accion = 'crear' | 'membresias' | 'desactivar' | 'reactivar' | 'restablecer'

/** Cuando la respuesta de `admin-usuarios` se pierde no se sabe si el cambio se hizo. */
export const SIN_RESPUESTA: Record<Accion, string> = {
  restablecer: 'No supimos si la contraseña cambió. La anterior puede ya no servir: vuelve a tocar «Nueva contraseña temporal» cuando tengas señal.',
  crear: 'Quizá la cuenta sí se creó: búscala en la lista antes de repetir.',
  membresias: 'No supimos si los roles se guardaron. Revísalos en la lista cuando tengas señal antes de repetir.',
  desactivar: 'No supimos si la cuenta se desactivó. Revísala en la lista cuando tengas señal antes de repetir.',
  reactivar: 'No supimos si la cuenta se reactivó. Revísala en la lista cuando tengas señal antes de repetir.',
}

/** El mensaje de la función (su cuerpo trae `error`), o nulo. El texto de la librería viene en inglés: no se muestra. */
export async function textoDeLaFuncion(error: unknown): Promise<string | null> {
  const contexto = (error as { context?: unknown })?.context as Response | undefined
  if (typeof contexto?.json !== 'function') return null
  const cuerpo = (await contexto.json().catch(() => null)) as { error?: string } | null
  return cuerpo?.error || null
}
