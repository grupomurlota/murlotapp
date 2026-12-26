import { m } from '../idioma/idioma.ts'

/** Incidencias de clientes («casos»). No son los pendientes de los centros (`incidencias.ts`). */

export type CategoriaCaso = 'sanitaria' | 'produccion' | 'equipo' | 'entrega' | 'calidad' | 'administrativa' | 'seguridad'
export type UrgenciaCaso = 'normal' | 'urgente'
export type EstadoCaso = 'abierta' | 'en_atencion' | 'esperando_cliente' | 'resuelta' | 'cerrada'

/** Los límites de la base para cada mensaje. */
export const LARGO_MENSAJE = 2000
export const MAXIMO_FOTOS = 3
export const BUCKET_PORTAL = 'portal'

/** En el orden en que se ofrecen. En el portal se traducen al pintarlas. */
export const NOMBRE_CATEGORIA_CASO: Record<CategoriaCaso, string> = {
  sanitaria: m('Salud de las aves'),
  produccion: m('Producción de huevo'),
  equipo: m('Equipo o instalaciones'),
  entrega: m('Entregas'),
  calidad: m('Calidad de un producto'),
  administrativa: m('Pagos y trámites'),
  seguridad: m('Seguridad'),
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
