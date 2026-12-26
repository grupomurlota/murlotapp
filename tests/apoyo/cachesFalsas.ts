/** Cache API en memoria (jsdom no la trae): lo justo que usa `guardados.ts`. */
export function crearCachesFalsas() {
  const cajas = new Map<string, Map<string, Response>>()
  const completa = (ruta: string) => new URL(ruta, 'http://localhost').href
  const caja = (nombre: string) => {
    const mia = cajas.get(nombre) ?? new Map<string, Response>()
    cajas.set(nombre, mia)
    return {
      keys: async () => [...mia.keys()].map((url) => ({ url })),
      match: async (ruta: string) => mia.get(completa(ruta))?.clone(),
      put: async (ruta: string, respuesta: Response) => void mia.set(completa(ruta), respuesta),
      delete: async (ruta: string) => mia.delete(completa(ruta)),
    }
  }
  const caches = {
    open: async (nombre: string) => caja(nombre),
    has: async (nombre: string) => cajas.has(nombre),
    delete: async (nombre: string) => cajas.delete(nombre),
    match: async (ruta: string, { cacheName }: { cacheName: string }) => cajas.get(cacheName)?.get(completa(ruta))?.clone(),
  }
  /** Rutas de los PDF guardados en el celular, de cualquier persona. */
  const pdf = () => [...cajas.values()].flatMap((c) => [...c.keys()]).filter((url) => url.endsWith('.pdf')).map((url) => url.split('/').slice(-2).join('/'))
  return { caches: caches as unknown as CacheStorage, cajas, pdf }
}
