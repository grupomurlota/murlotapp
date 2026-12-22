import type { EstadoTareaRutina } from '../lib/supabase/tipos'
import { EnlaceBoton } from './Boton'
import { Icono } from './Icono'
import { Insignia, type EstadoInsignia } from './Insignia'

interface Props {
  /** Código de la plantilla (R-02). */
  codigo: string
  nombre: string
  /** Área o parvada ("Corral 3", "Parvada REP-DOMI-01"); nulo si la rutina es de todo el centro. */
  lugar: string | null
  /** "16:00", "Cierre del día"… */
  horaSugerida?: string | null
  /** Estado de la tarea, o «por_enviar» si quedó guardada en el celular y falta que llegue. */
  estado: EstadoTareaRutina | 'por_enviar'
  /** La captura tiene avisos de validación (por ejemplo, «igual que ayer»). */
  conAviso?: boolean
  /** A dónde lleva el botón Capturar. */
  a: string
}

/** El color nunca va solo: cada estado tiene ícono y palabra (Insignia). */
const INSIGNIA: Record<EstadoTareaRutina | 'por_enviar', { estado: EstadoInsignia; texto: string }> = {
  pendiente: { estado: 'pendiente', texto: 'Pendiente' },
  // Guardada en el celular, se envía sola (ícono de reloj).
  por_enviar: { estado: 'pendiente', texto: 'Por enviar' },
  borrador: { estado: 'pendiente', texto: 'En borrador' },
  enviada: { estado: 'enviado', texto: 'Enviada' },
  revisada: { estado: 'completo', texto: 'Revisada' },
  // SUPUESTO: una rutina omitida (con motivo) se muestra como pendiente de revisar, con su palabra.
  omitida: { estado: 'pendiente', texto: 'Omitida' },
}

/** Tarjeta de rutina de la pantalla Hoy (docs/05 §9). Botón de 56 px y texto de 18 px. */
export function TarjetaRutina({ codigo, nombre, lugar, horaSugerida, estado, conAviso = false, a }: Props) {
  const insignia = INSIGNIA[estado]
  const yaEnviada = estado === 'enviada' || estado === 'revisada' || estado === 'por_enviar'
  const accion = yaEnviada ? 'Ver' : estado === 'borrador' ? 'Seguir capturando' : 'Capturar'
  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-pulpa p-4 text-tinta">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-titulo text-xl font-semibold leading-tight">{nombre}</h3>
          <p className="text-base text-tinta-2">
            <span className="sr-only">Rutina </span>
            {codigo}
            {lugar ? ` · ${lugar}` : ''}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Insignia estado={insignia.estado} texto={insignia.texto} />
          {conAviso ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-yema px-3 py-1 text-base font-semibold text-yema-texto">
              <Icono nombre="alertas" className="size-5" />
              Con aviso
            </span>
          ) : null}
        </div>
      </div>
      {horaSugerida ? (
        <p className="inline-flex items-center gap-2 text-lg">
          <Icono nombre="pendiente" className="size-5 text-tinta-2" />
          <span>
            <span className="text-tinta-2">Sugerido: </span>
            <span className="font-semibold">{horaSugerida}</span>
          </span>
        </p>
      ) : null}
      <EnlaceBoton to={a} tamano="captura" variante={yaEnviada ? 'secundario' : 'primario'} ancho>
        <Icono nombre="capturar" className="size-6" />
        {accion}
        <span className="sr-only">
          {` ${nombre}`}
          {lugar ? `, ${lugar}` : ''}
        </span>
      </EnlaceBoton>
    </article>
  )
}
