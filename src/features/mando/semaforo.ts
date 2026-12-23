import type { NombreIcono } from '../../components/Icono'
import type { EstadoInsignia } from '../../components/Insignia'
import type { ResumenCentro } from './useDatosMando'

export type Semaforo = { texto: string; icono: NombreIcono; estado: EstadoInsignia }

/** El centro todavía no empieza a usar la app (sin capturas, o con fecha de arranque futura). */
export function porArrancar(r: Pick<ResumenCentro, 'arranque' | 'dias'>): boolean {
  const hoy = r.dias[r.dias.length - 1]
  return r.arranque === null || (hoy !== undefined && r.arranque > hoy.fecha)
}

/**
 * Semáforo del centro (RF-MAN-01): crítico si hay alertas críticas abiertas; atención si hay
 * avisos abiertos o ayer quedaron rutinas sin capturar; al día si no. Un centro sin alertas que
 * todavía no arranca con la app no va «al día», va «Por arrancar»; y a quien no puede ver las
 * rutinas se le dice eso. Siempre con ícono y palabra.
 * SUPUESTO: con dos centros en el piloto, secciones en lugar del mapa de México.
 */
export function semaforoCentro(r: Pick<ResumenCentro, 'alertasAbiertas' | 'veRutinas' | 'arranque' | 'dias'>): Semaforo {
  if (r.alertasAbiertas.some((a) => a.severidad === 'critica')) return { texto: 'Crítico', icono: 'alertas', estado: 'alerta' }
  const ayer = r.dias[r.dias.length - 2]
  if (r.alertasAbiertas.length > 0 || (ayer && ayer.faltantes > 0)) return { texto: 'Atención', icono: 'alertas', estado: 'aviso' }
  if (!r.veRutinas) return { texto: 'Sin acceso a rutinas', icono: 'ocultar', estado: 'pendiente' }
  if (porArrancar(r)) return { texto: 'Por arrancar', icono: 'hoy', estado: 'pendiente' }
  return { texto: 'Al día', icono: 'completo', estado: 'completo' }
}

