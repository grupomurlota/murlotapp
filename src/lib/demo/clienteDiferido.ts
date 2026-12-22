/**
 * Cliente «diferido»: un objeto que se usa igual que el cliente real (encadenando
 * `supabase.from('x').select().eq(...)`, `supabase.auth.getSession()`, ...) pero que solo carga
 * el cliente de verdad (con import() dinámico) la primera vez que se espera un resultado.
 *
 * Así src/lib/supabase/cliente.ts puede exportar un cliente de forma síncrona en modo
 * demostración sin meter PGlite en el paquete principal. Este módulo no importa nada pesado.
 *
 * Cómo funciona: cada acceso a una propiedad o llamada se anota en una lista de pasos; al hacer
 * `await` (then/catch/finally), se carga el cliente, se repiten los pasos y se espera el resultado.
 * La única llamada que debe responder en el acto es `auth.onAuthStateChange`, que regresa su
 * suscripción de inmediato y se conecta al cliente real cuando termina de cargar.
 */

interface Paso {
  propiedad: string
  argumentos?: unknown[]
}

type Funcion = (...args: unknown[]) => unknown

export function crearClienteDiferido<T extends object>(cargar: () => Promise<T>): T {
  let promesa: Promise<T> | null = null
  const obtener = (): Promise<T> => {
    if (!promesa) {
      promesa = cargar().catch((error: unknown) => {
        // Que el siguiente intento vuelva a probar (por ejemplo, si falló la descarga del chunk).
        promesa = null
        throw error
      })
    }
    return promesa
  }

  const repetir = async (pasos: readonly Paso[]): Promise<unknown> => {
    let actual: unknown = await obtener()
    for (const paso of pasos) {
      const padre = actual as Record<string, unknown>
      const valor = padre[paso.propiedad]
      actual = paso.argumentos ? (valor as Funcion).apply(padre, paso.argumentos) : valor
    }
    // Si el último valor es «thenable» (una consulta), el await de quien llama lo resuelve.
    return actual
  }

  const suscripcionDiferida = (argumentos: unknown[]) => {
    let cancelada = false
    let real: { unsubscribe: () => void } | null = null
    void obtener()
      .then((cliente) => {
        if (cancelada) return
        const auth = (cliente as unknown as { auth: { onAuthStateChange: Funcion } }).auth
        const respuesta = auth.onAuthStateChange(...argumentos) as { data: { subscription: { unsubscribe: () => void } } }
        real = respuesta.data.subscription
      })
      .catch(() => undefined)
    return {
      data: {
        subscription: {
          id: 'diferida',
          callback: argumentos[0],
          unsubscribe: () => {
            cancelada = true
            real?.unsubscribe()
          },
        },
      },
    }
  }

  const nodo = (pasos: readonly Paso[]): unknown =>
    new Proxy(function diferido() {}, {
      get(_objetivo, propiedad) {
        if (typeof propiedad === 'symbol' || propiedad === 'toJSON') return undefined
        if (propiedad === 'then' || propiedad === 'catch' || propiedad === 'finally') {
          // La raíz (el cliente) no es «thenable»: si lo fuera, `await cliente` se quedaría esperando.
          if (pasos.length === 0) return undefined
          const resultado = repetir(pasos)
          return (resultado[propiedad] as Funcion).bind(resultado)
        }
        return nodo([...pasos, { propiedad }])
      },
      apply(_objetivo, _este, argumentos: unknown[]) {
        const ultimo = pasos[pasos.length - 1]
        if (!ultimo) throw new TypeError('El cliente no es una función.')
        if (pasos.length === 2 && pasos[0]?.propiedad === 'auth' && ultimo.propiedad === 'onAuthStateChange') {
          return suscripcionDiferida(argumentos)
        }
        return nodo([...pasos.slice(0, -1), { propiedad: ultimo.propiedad, argumentos }])
      },
    })

  return nodo([]) as T
}
