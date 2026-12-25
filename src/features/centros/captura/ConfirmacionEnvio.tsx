import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { liveQuery } from 'dexie'
import { EnlaceBoton } from '../../../components/Boton'
import { Huevo, type EstadoDibujo } from '../../../components/Huevo'
import type { CapturaLocal } from '../../../lib/offline/db'
import { esperaParvada, parvadasSinCrear } from '../../../lib/offline/dependencias'
import { useEnLinea } from '../../../lib/offline/useEnLinea'
import { fraseEnviada, fraseGuardadaSinSenal } from './logica'
import { useCapturaLocal } from './useCapturaLocal'

interface Mensaje {
  titulo: string
  texto: string
  huevo: EstadoDibujo
}

function mensajeDe(captura: CapturaLocal | null, enLinea: boolean, nombre: string, sinCrear: ReadonlySet<string>): Mensaje {
  if (captura?.estado === 'enviada') {
    return { titulo: 'Enviada', texto: fraseEnviada(nombre), huevo: 'enviado' }
  }
  if (captura?.estado === 'error') {
    return {
      titulo: 'Guardada, sin enviar',
      texto: 'Está guardada en tu celular, pero no se pudo enviar. Ábrela desde Por enviar para corregirla.',
      huevo: 'alerta',
    }
  }
  if (!enLinea) {
    return { titulo: 'Guardada en tu celular', texto: `No hay señal. ${fraseGuardadaSinSenal(nombre)}`, huevo: 'por_enviar' }
  }
  if (captura && esperaParvada(captura, sinCrear)) {
    return { titulo: 'Guardada en tu celular', texto: 'Espera a que se envíe la separación que creó la parvada nueva. Se envía sola después.', huevo: 'por_enviar' }
  }
  // Con señal pero ya falló un intento (señal débil, red sin internet): espera su reintento.
  if (captura && (captura.intentos > 0 || captura.ultimoError)) {
    return { titulo: 'Guardada en tu celular', texto: `Todavía no se ha enviado. ${fraseGuardadaSinSenal(nombre)}`, huevo: 'por_enviar' }
  }
  // Con señal: la cola la está enviando. «Enviada» (y la palomita) solo cuando el servidor confirma.
  return { titulo: 'Enviando…', texto: 'Ya quedó guardada en tu celular. Puedes seguir con lo demás.', huevo: 'por_enviar' }
}

interface PropsMarco extends Mensaje {
  /** El lector de pantalla oye los cambios («Enviando…» → «Enviada»). */
  enVivo?: boolean
  /** Lleva el foco al título al aparecer. */
  enfocar?: boolean
  children: ReactNode
}

/** También la usa el conteo de la bodega, que son varias capturas. */
export function MarcoMensaje({ titulo, texto, huevo, enVivo = false, enfocar = false, children }: PropsMarco) {
  const id = useId()
  const refTitulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!enfocar) return
    window.scrollTo(0, 0)
    refTitulo.current?.focus({ preventScroll: true })
  }, [enfocar])
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6 py-6">
      <div role={enVivo ? 'status' : undefined} className="flex flex-col items-start gap-3">
        <Huevo estado={huevo} className="size-20" />
        {/* Con letra grande el título deja de crecer cuando «Guardada» ya llena una pantalla angosta. */}
        <h2 id={id} ref={refTitulo} tabIndex={-1} className="max-w-full text-[min(1.875rem,16vw)] leading-tight wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta">
          {titulo}
        </h2>
        <p className="text-lg leading-snug">{texto}</p>
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

/**
 * A Hoy se va reemplazando esta pantalla, para que «atrás» en el celular no regrese a un formulario ya
 * enviado. A Por enviar no: su flecha tomaría la misma lista como pantalla anterior.
 */
function Volver({ a, children }: { a: string; children: ReactNode }) {
  return (
    <EnlaceBoton to={a} replace={a === '/centros/hoy'} tamano="captura" ancho>
      {children}
    </EnlaceBoton>
  )
}

const VerPendientes = () => (
  <EnlaceBoton to="/centros/pendientes" replace variante="secundario" tamano="captura" ancho>
    Ver lo que está por enviar
  </EnlaceBoton>
)

interface PropsConfirmacion {
  nombre: string
  volverA: string
  volverTexto: string
  /** Otra cosa que se puede hacer al terminar («Registrar otra área»). Siempre es botón secundario. */
  otra?: { a: string; texto: string }
}

/** Igual que a Hoy: reemplaza esta pantalla, para que «atrás» no regrese a un formulario ya enviado. */
function Otra({ a, texto }: { a: string; texto: string }) {
  return (
    <EnlaceBoton to={a} replace variante="secundario" tamano="captura" ancho>
      {texto}
    </EnlaceBoton>
  )
}

/**
 * Pantalla después de «Enviar»: «Enviando…» mientras la cola la manda, «Enviada» solo cuando el
 * servidor confirmó (docs/05 principio 4) y, sin señal o tras un intento fallido, que quedó guardada
 * y se enviará sola.
 */
export function ConfirmacionEnvio({ capturaId, nombre, volverA, volverTexto, otra }: PropsConfirmacion & { capturaId: string }) {
  const captura = useCapturaLocal(capturaId)
  const enLinea = useEnLinea()
  const [sinCrear, setSinCrear] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const suscripcion = liveQuery(() => parvadasSinCrear()).subscribe({ next: setSinCrear, error: () => undefined })
    return () => suscripcion.unsubscribe()
  }, [])
  // SUPUESTO: si se llegó desde Por enviar, «Volver a Por enviar» ya lleva ahí; no se repite.
  const conPendientes = captura !== null && captura.estado !== 'enviada' && volverA !== '/centros/pendientes'
  return (
    <MarcoMensaje {...mensajeDe(captura, enLinea, nombre, sinCrear)} enVivo enfocar>
      <Volver a={volverA}>{volverTexto}</Volver>
      {otra ? <Otra {...otra} /> : null}
      {conPendientes ? <VerPendientes /> : null}
    </MarcoMensaje>
  )
}

/** Al abrir una rutina que ya se envió o ya está en la cola: no se captura dos veces. */
export function EstadoCapturaGuardada({ captura, nombre, volverA, volverTexto, otra }: PropsConfirmacion & { captura: CapturaLocal | null }) {
  const enviada = !captura || captura.estado === 'enviada'
  return (
    <MarcoMensaje
      titulo={enviada ? 'Ya se envió' : 'Ya está por enviar'}
      texto={enviada ? fraseEnviada(nombre) : fraseGuardadaSinSenal(nombre)}
      huevo={enviada ? 'enviado' : 'por_enviar'}
    >
      <Volver a={volverA}>{volverTexto}</Volver>
      {otra ? <Otra {...otra} /> : null}
      {!enviada && volverA !== '/centros/pendientes' ? <VerPendientes /> : null}
    </MarcoMensaje>
  )
}
