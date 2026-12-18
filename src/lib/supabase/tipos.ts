import type { RolApp } from './roles'

/**
 * Tipos de las tablas base (docs/04, secciones 1 y 2), alineados con supabase/migrations/0001_base.sql.
 * Si la migración cambia, se ajustan aquí y en `sesion.tsx`.
 */

interface ColumnasComunes {
  id: string
  creado_en: string
  creado_por: string | null
  actualizado_en: string | null
  actualizado_por: string | null
}

export type TipoOrganizacion = 'murlota' | 'productor' | 'empresa' | 'gobierno' | 'fundacion' | 'socio_ciidenna'

export interface Organizacion extends ColumnasComunes {
  nombre: string
  tipo: TipoOrganizacion
  rfc: string | null
  municipio: string | null
  estado: string | null
  contacto_principal: string | null
  activa: boolean
  archivado_en: string | null
}

/** La persona usa el mismo UUID que `auth.users` (`personas.id = auth.uid()`). */
export interface Persona extends ColumnasComunes {
  nombre: string
  correo: string | null
  celular: string | null
  idioma: string
  preferencias_aviso: Record<string, unknown>
  /** Nunca se borra a una persona: se desactiva (RF-ACC-05). */
  activa: boolean
  aviso_privacidad_aceptado_en: string | null
}

export interface Centro extends ColumnasComunes {
  /** CDMX, VER, VCZ, TET, COL */
  codigo: string
  nombre: string
  estado: string | null
  municipio: string | null
  socio_id: string | null
  responsable_id: string | null
  zona_horaria: string
  activo: boolean
  archivado_en: string | null
}

/** Datos mínimos de un centro que la app guarda para trabajar sin señal. */
export type CentroResumen = Pick<Centro, 'id' | 'codigo' | 'nombre' | 'activo'>

export interface Membresia extends ColumnasComunes {
  persona_id: string
  rol: RolApp
  /** Nulo en los roles de red: ven todos los centros. */
  centro_id: string | null
  organizacion_id: string | null
  /** Fecha `AAAA-MM-DD` */
  desde: string
  /** Fecha `AAAA-MM-DD` o nulo si no tiene fin */
  hasta: string | null
}

/** Zona horaria de los centros del piloto. La base usa la misma en `public.hoy_mx()`. */
export const ZONA_HORARIA_MEXICO = 'America/Mexico_City'

const formatoFechaMexico = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA_MEXICO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * Fecha de hoy en la Ciudad de México, `AAAA-MM-DD`, sin importar la zona del celular
 * ni la del servidor (UTC). Igual que `public.hoy_mx()` en la base.
 */
export function fechaHoyMexico(fecha: Date = new Date()): string {
  const partes = Object.fromEntries(formatoFechaMexico.formatToParts(fecha).map((p) => [p.type, p.value]))
  return `${partes.year}-${partes.month}-${partes.day}`
}

/** Membresía vigente: `desde <= hoy` y (`hasta` nulo o `hasta >= hoy`), con «hoy» de México. Igual que en la base. */
export function esMembresiaVigente(membresia: Pick<Membresia, 'desde' | 'hasta'>, hoy: string = fechaHoyMexico()): boolean {
  const desde = (membresia.desde ?? '').slice(0, 10)
  const hasta = membresia.hasta ? membresia.hasta.slice(0, 10) : null
  return desde <= hoy && (hasta === null || hasta >= hoy)
}
