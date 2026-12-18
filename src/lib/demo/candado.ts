/**
 * Candado (mutex) sencillo con una cola de promesas.
 *
 * PGlite tiene una sola conexión: dos transacciones con `set local role` no deben
 * mezclarse. Todo lo que toca la base de demostración pasa por aquí, una cosa a la vez.
 * No es reentrante: dentro de `conCandado` no se vuelve a pedir el mismo candado.
 */
export class Candado {
  #cola: Promise<void> = Promise.resolve()

  conCandado<T>(fn: () => Promise<T>): Promise<T> {
    const resultado = this.#cola.then(fn)
    // La cola sigue aunque una tarea falle.
    this.#cola = resultado.then(
      () => undefined,
      () => undefined,
    )
    return resultado
  }
}
