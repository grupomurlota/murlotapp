import type { SupabaseClient } from '@supabase/supabase-js'
import { PREFIJO_BIBLIOTECA, PREFIJO_PORTAL } from '../../lib/supabase/sesion'
import type { DocumentoPortal, GranjaPortal } from './tiposPortal'

/**
 * La biblioteca y las granjas en el celular, para leer sin señal: una caché del navegador por persona, con la última
 * lista de cada organización, los PDF que la persona guardó y lo último que vio en Mi granja. Se borra al salir (`sesion.tsx`) y al cerrarse el portal;
 * un PDF también se borra cuando su versión ya no viene en la lista.
 */

export const BUCKET_BIBLIOTECA = 'biblioteca'

export interface BibliotecaGuardada {
  /** La última lista que contestó la base; nula si no hay. */
  documentos: DocumentoPortal[] | null
  /** Rutas (`archivo`) de los PDF guardados. */
  pdf: string[]
  /** Documentos que la persona tenía guardados y ya van en otra versión. */
  porRenovar: string[]
}

const NADA: BibliotecaGuardada = { documentos: null, pdf: [], porRenovar: [] }
const RAIZ = '/biblioteca-guardada/'
const LISTA = 'lista'
const GRANJA = 'granja'
const direccion = (org: string, nombre: string) => `${RAIZ}${org}/${nombre}`

/** Al salir o cerrarse el portal, esta llave se quita antes que la caché. */
function abierto(uid: string): boolean {
  try {
    return localStorage.getItem(PREFIJO_PORTAL + uid) !== null
  } catch {
    return false
  }
}

/** Los cambios van de uno en uno: abrir el portal y abrir la biblioteca la ponen al día a la vez. */
let anterior: Promise<unknown> = Promise.resolve()

/** Una descarga que termina después de salir no deja nada en el celular. */
function escribir<T>(uid: string, hacer: (caja: Cache) => Promise<T>): Promise<T> {
  const cambio = anterior.then(async () => {
    if (!abierto(uid)) throw new Error('El portal ya no está abierto en este celular.')
    try {
      return await hacer(await caches.open(PREFIJO_BIBLIOTECA + uid))
    } finally {
      if (!abierto(uid)) await borrarGuardados(uid)
    }
  })
  anterior = cambio.catch(() => undefined)
  return cambio
}

/** Lo guardado de cada organización: `[organización, nombre]`. */
async function contenido(caja: Cache): Promise<[string, string][]> {
  return (await caja.keys()).map(({ url }) => {
    const [org = '', ...nombre] = new URL(url).pathname.slice(RAIZ.length).split('/')
    return [org, nombre.join('/')]
  })
}

async function leer(caja: Cache, org: string): Promise<BibliotecaGuardada> {
  const lista = (await (await caja.match(direccion(org, LISTA)))?.json()) as Omit<BibliotecaGuardada, 'pdf'> | undefined
  const pdf = (await contenido(caja)).filter(([de, nombre]) => de === org && nombre !== LISTA && nombre !== GRANJA).map(([, nombre]) => nombre)
  return { ...NADA, ...lista, pdf }
}

export async function leerGuardados(uid: string, org: string): Promise<BibliotecaGuardada> {
  try {
    const nombre = PREFIJO_BIBLIOTECA + uid
    return (await caches.has(nombre)) ? await leer(await caches.open(nombre), org) : NADA
  } catch {
    // Sin caché en este navegador, la biblioteca funciona igual con señal.
    return NADA
  }
}

/** Con la lista recién llegada: borra los PDF que ya no vienen en ella y la guarda. */
export async function ponerAlDia(uid: string, org: string, documentos: DocumentoPortal[]): Promise<BibliotecaGuardada> {
  try {
    return await escribir(uid, async (caja) => {
      const antes = await leer(caja, org)
      const vigentes = new Set(documentos.map((d) => d.archivo))
      const viejos = antes.pdf.filter((ruta) => !vigentes.has(ruta))
      for (const ruta of viejos) await caja.delete(direccion(org, ruta))
      const pdf = antes.pdf.filter((ruta) => vigentes.has(ruta))
      const tenia = new Set([...antes.porRenovar, ...viejos.map((ruta) => ruta.split('/')[0])])
      const porRenovar = documentos.filter((d) => d.archivo && tenia.has(d.id) && !pdf.includes(d.archivo)).map((d) => d.id)
      await caja.put(direccion(org, LISTA), new Response(JSON.stringify({ documentos, porRenovar })))
      return { documentos, pdf, porRenovar }
    })
  } catch {
    return { ...(await leerGuardados(uid, org)), documentos }
  }
}

export function guardarPdf(uid: string, org: string, archivo: string, pdf: Blob): Promise<void> {
  return escribir(uid, (caja) => caja.put(direccion(org, archivo), new Response(pdf, { headers: { 'Content-Type': 'application/pdf' } })))
}

export async function quitarPdf(uid: string, org: string, archivo: string): Promise<void> {
  await escribir(uid, (caja) => caja.delete(direccion(org, archivo)))
}

export async function leerPdf(uid: string, org: string, archivo: string): Promise<Blob | null> {
  try {
    const respuesta = await caches.match(direccion(org, archivo), { cacheName: PREFIJO_BIBLIOTECA + uid })
    return (await respuesta?.blob()) ?? null
  } catch {
    return null
  }
}

export interface GranjasGuardadas {
  granjas: GranjaPortal[]
  vistasEn: string
}

/** Lo que acaba de contestar `portal_mi_granja`. Si no se puede guardar, la pantalla funciona igual con señal. */
export async function guardarGranjas(uid: string, org: string, granjas: GranjaPortal[]): Promise<void> {
  const guardadas: GranjasGuardadas = { granjas, vistasEn: new Date().toISOString() }
  await escribir(uid, (caja) => caja.put(direccion(org, GRANJA), new Response(JSON.stringify(guardadas)))).catch(() => undefined)
}

export async function leerGranjas(uid: string, org: string): Promise<GranjasGuardadas | null> {
  try {
    const respuesta = await caches.match(direccion(org, GRANJA), { cacheName: PREFIJO_BIBLIOTECA + uid })
    return ((await respuesta?.json()) as GranjasGuardadas | undefined) ?? null
  } catch {
    return null
  }
}

export async function borrarGuardados(uid: string): Promise<void> {
  try {
    await caches.delete(PREFIJO_BIBLIOTECA + uid)
  } catch {
    // Sin caché en este navegador no hay nada guardado.
  }
}

/** Al abrir el portal con señal: borra lo de organizaciones que ya no son suyas y pone al día lo demás. */
export async function revisarGuardados(cliente: SupabaseClient, uid: string, organizaciones: string[]): Promise<void> {
  try {
    if (!(await caches.has(PREFIJO_BIBLIOTECA + uid))) return
    const guardadas = await escribir(uid, async (caja) => {
      const todo = await contenido(caja)
      for (const [org, nombre] of todo) if (!organizaciones.includes(org)) await caja.delete(direccion(org, nombre))
      return organizaciones.filter((org) => todo.some(([de, nombre]) => de === org && nombre !== GRANJA))
    })
    for (const org of guardadas) {
      const { data, error } = await cliente.rpc('portal_biblioteca', { p_org: org })
      if (!error) await ponerAlDia(uid, org, (data ?? []) as DocumentoPortal[])
    }
  } catch {
    // Se vuelve a revisar la próxima vez que abra el portal.
  }
}

/** Se baja con los permisos de la sesión: nunca se arma un enlace que otra persona pueda abrir. */
export async function bajarPdf(cliente: SupabaseClient, archivo: string, bucket = BUCKET_BIBLIOTECA): Promise<Blob> {
  const { data, error } = await cliente.storage.from(bucket).download(archivo)
  if (error) throw error
  return data
}
