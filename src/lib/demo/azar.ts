/**
 * Generador pseudoaleatorio con semilla para los datos de demostración (docs/TECNICO-PILOTO.md §10).
 *
 * Misma semilla → mismos números, en cualquier celular o computadora: así los datos inventados son
 * reproducibles y las pruebas pueden comprobarlos. NO sirve para nada de seguridad.
 *
 * Algoritmo mulberry32 (32 bits, dominio público).
 */

export interface Azar {
  /** Número en [0, 1). */
  siguiente(): number
  /** Entero entre `min` y `max`, ambos incluidos. */
  entero(min: number, max: number): number
  /** Un elemento de la lista (error si está vacía). */
  elegir<T>(lista: readonly T[]): T
  /** true con probabilidad `p` (0 a 1). */
  probabilidad(p: number): boolean
}

/** Crea un generador mulberry32 con esa semilla (se usa como entero de 32 bits). */
export function crearAzar(semilla: number): Azar {
  let estado = semilla >>> 0

  const siguiente = (): number => {
    estado = (estado + 0x6d2b79f5) >>> 0
    let t = estado
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  return {
    siguiente,
    entero(min, max) {
      const bajo = Math.ceil(Math.min(min, max))
      const alto = Math.floor(Math.max(min, max))
      return bajo + Math.floor(siguiente() * (alto - bajo + 1))
    },
    elegir(lista) {
      if (lista.length === 0) throw new Error('No se puede elegir de una lista vacía.')
      return lista[Math.floor(siguiente() * lista.length)] as (typeof lista)[number]
    },
    probabilidad(p) {
      return siguiente() < p
    },
  }
}

/**
 * Semilla de 32 bits a partir de un texto (FNV-1a). Cada bloque usa la suya
 * (`crearAzar(semillaDeTexto('demo:tareas'))`): así agregar los datos de un bloque nuevo no cambia
 * los que ya generaban los demás.
 */
export function semillaDeTexto(texto: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
