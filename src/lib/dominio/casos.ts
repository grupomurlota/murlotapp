/** Incidencias de clientes («casos»). No son los pendientes de los centros (`incidencias.ts`). */

export type CategoriaCaso = 'sanitaria' | 'produccion' | 'equipo' | 'entrega' | 'calidad' | 'administrativa' | 'seguridad'
export type UrgenciaCaso = 'normal' | 'urgente'
export type EstadoCaso = 'abierta' | 'en_atencion' | 'esperando_cliente' | 'resuelta' | 'cerrada'

/** Los límites de la base para cada mensaje. */
export const LARGO_MENSAJE = 2000
export const MAXIMO_FOTOS = 3
export const BUCKET_PORTAL = 'portal'

/** En el orden en que se ofrecen. */
export const NOMBRE_CATEGORIA_CASO: Record<CategoriaCaso, string> = {
  sanitaria: 'Salud de las aves',
  produccion: 'Producción de huevo',
  equipo: 'Equipo o instalaciones',
  entrega: 'Entregas',
  calidad: 'Calidad de un producto',
  administrativa: 'Pagos y trámites',
  seguridad: 'Seguridad',
}
export const CATEGORIAS_CASO = Object.keys(NOMBRE_CATEGORIA_CASO) as CategoriaCaso[]

/** Como los lee el equipo. */
export const NOMBRE_ESTADO_CASO: Record<EstadoCaso, string> = {
  abierta: 'Abierto',
  en_atencion: 'En atención',
  esperando_cliente: 'Esperando al cliente',
  resuelta: 'Resuelto',
  cerrada: 'Cerrado',
}

export interface MensajeCaso {
  id: string
  del_cliente: boolean
  texto: string
  /** Rutas en el bucket `portal`. */
  fotos: string[]
  enviado_en: string
}
