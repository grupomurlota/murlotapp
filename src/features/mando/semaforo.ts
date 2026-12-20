import type { NombreIcono } from '../../components/Icono'
import type { ResumenCentro } from './useDatosMando'

export type Semaforo = { texto: string; icono: NombreIcono; clases: string }

/**
 * Semáforo del centro (RF-MAN-01): crítico si hay alertas críticas abiertas; atención si hay
 * avisos abiertos o ayer quedaron rutinas sin capturar; al día si no. Siempre con ícono y palabra.
 * SUPUESTO: con dos centros en el piloto, tarjetas en lugar del mapa de México.
 */
export function semaforoCentro(r: Pick<ResumenCentro, 'alertasAbiertas' | 'dias'>): Semaforo {
  if (r.alertasAbiertas.some((a) => a.severidad === 'critica')) return { texto: 'Crítico', icono: 'alertas', clases: 'bg-granate text-white' }
  const ayer = r.dias[r.dias.length - 2]
  if (r.alertasAbiertas.length > 0 || (ayer && ayer.faltantes > 0)) return { texto: 'Atención', icono: 'pendiente', clases: 'bg-yema text-yema-texto' }
  return { texto: 'Al día', icono: 'completo', clases: 'bg-verde-huevo text-tinta' }
}

