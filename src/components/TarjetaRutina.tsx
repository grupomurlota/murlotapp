import type { EstadoTareaRutina } from '../lib/supabase/tipos'
import { FilaLista } from './FilaLista'
import type { EstadoDibujo } from './Huevo'
import { Icono } from './Icono'

type EstadoFila = EstadoTareaRutina | 'por_enviar' | 'con_error'

interface Props {
  /** Código de la plantilla (R-02). Es interno: no se muestra. */
  codigo?: string
  nombre: string
  /** Área o parvada ("Corral 3", "REP-DOMI-01"); nulo si la rutina es de todo el centro. */
  lugar: string | null
  /** "16:00", "Cierre del día"… */
  horaSugerida?: string | null
  /** "8:10", si ya se envió y se sabe a qué hora. */
  horaEnvio?: string | null
  /**
   * Estado de la tarea; «por_enviar» si quedó guardada en el celular y falta que llegue; «con_error» si no
   * se pudo enviar y hay que revisarla.
   */
  estado: EstadoFila
  /** La captura tiene avisos de validación (por ejemplo, «igual que ayer»). */
  conAviso?: boolean
  /** A dónde lleva. */
  a: string
  /** Sin línea arriba: el primer renglón de una lista que ya trae la suya. */
  sinLinea?: boolean
}

/** El color nunca va solo: cada estado tiene su huevo y su palabra. */
const ESTADO: Record<EstadoFila, { huevo: EstadoDibujo; palabra: string; verbo: string }> = {
  pendiente: { huevo: 'vacio', palabra: 'Pendiente', verbo: 'Capturar' },
  borrador: { huevo: 'a_medias', palabra: 'A medias', verbo: 'Seguir capturando' },
  por_enviar: { huevo: 'por_enviar', palabra: 'Por enviar', verbo: 'Ver' },
  con_error: { huevo: 'con_error', palabra: 'Con error, revísala', verbo: 'Revisar' },
  enviada: { huevo: 'enviado', palabra: 'Enviada', verbo: 'Ver' },
  revisada: { huevo: 'enviado', palabra: 'Revisada', verbo: 'Ver' },
  // SUPUESTO: una rutina omitida (con motivo) deja su hueco vacío y se puede capturar.
  omitida: { huevo: 'vacio', palabra: 'Omitida', verbo: 'Capturar' },
}

/** «16:00» → «a las 16:00»; «Cierre del día» → «al cierre del día»; lo demás, tal cual en minúscula. */
function cuandoToca(hora: string): string {
  if (/^0?1:/.test(hora)) return `a la ${hora}`
  if (/^\d/.test(hora)) return `a las ${hora}`
  const minuscula = hora.charAt(0).toLocaleLowerCase('es-MX') + hora.slice(1)
  return minuscula.startsWith('cierre') ? `al ${minuscula}` : minuscula
}

/** Renglón de rutina de la pantalla Hoy (docs/05 §9): primero el lugar, luego qué rutina, estado y hora. */
export function TarjetaRutina({ nombre, lugar, horaSugerida, horaEnvio, estado, conAviso = false, a, sinLinea }: Props) {
  const e = ESTADO[estado]
  const hecha = estado === 'enviada' || estado === 'revisada' || estado === 'por_enviar' || estado === 'con_error'
  const cuando = estado === 'enviada' && horaEnvio ? ` a las ${horaEnvio}` : !hecha && horaSugerida ? `, ${cuandoToca(horaSugerida)}` : ''
  return (
    <FilaLista
      como="article"
      sinLinea={sinLinea}
      a={a}
      tono={estado === 'con_error' ? 'error' : 'normal'}
      verbo={e.verbo}
      huevo={conAviso && (estado === 'enviada' || estado === 'revisada') ? 'alerta' : e.huevo}
      titulo={lugar ?? nombre}
      nivel={3}
      detalle={lugar ? nombre : undefined}
      masDetalle={
        <>
          <span className={estado === 'con_error' ? 'font-bold text-error' : hecha ? '' : 'text-tinta'}>{e.palabra}</span>
          {cuando}
          {conAviso && estado !== 'con_error' ? (
            <span className="flex items-center gap-1.5 text-tinta">
              <Icono nombre="alertas" className="size-5 shrink-0" />
              Con aviso
            </span>
          ) : null}
        </>
      }
    />
  )
}
