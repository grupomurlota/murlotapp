import { useEffect, useRef } from 'react'
import { EnlaceBoton } from '../../../components/Boton'
import { Icono, type NombreIcono } from '../../../components/Icono'
import type { CapturaLocal } from '../../../lib/offline/db'
import { useEnLinea } from '../../../lib/offline/useEnLinea'
import { fraseEnviada, fraseGuardadaSinSenal } from './logica'
import { useCapturaLocal } from './useCapturaLocal'

interface Mensaje {
  titulo: string
  texto: string
  icono: NombreIcono
  clases: string
}

function mensajeDe(captura: CapturaLocal | null, enLinea: boolean, nombre: string): Mensaje {
  if (captura?.estado === 'enviada') {
    return { titulo: 'Enviada', texto: fraseEnviada(nombre), icono: 'completo', clases: 'bg-verde-huevo text-tinta' }
  }
  if (captura?.estado === 'error') {
    return {
      titulo: 'Guardada, sin enviar',
      texto: `${fraseGuardadaSinSenal(nombre)} Hubo un problema al enviar; revisa Pendientes por enviar.`,
      icono: 'alertas',
      clases: 'bg-yema text-yema-texto',
    }
  }
  if (!enLinea) {
    return {
      titulo: 'Guardada en tu celular',
      texto: `No hay señal. ${fraseGuardadaSinSenal(nombre)}`,
      icono: 'sinSenal',
      clases: 'bg-yema text-yema-texto',
    }
  }
  // Con señal pero ya falló un intento (señal débil, red sin internet): espera su reintento.
  if (captura && (captura.intentos > 0 || captura.ultimoError)) {
    return {
      titulo: 'Guardada en tu celular',
      texto: `Todavía no llega al servidor. ${fraseGuardadaSinSenal(nombre)}`,
      icono: 'sinSenal',
      clases: 'bg-yema text-yema-texto',
    }
  }
  // Con señal: la cola la está enviando. «Enviada» (y el verde) solo cuando el servidor confirma.
  return {
    titulo: 'Enviando…',
    texto: 'Ya quedó guardada en tu celular. Puedes seguir con lo demás.',
    icono: 'pendiente',
    clases: 'bg-pulpa text-tinta',
  }
}

/**
 * Pantalla después de «Enviar»: «Enviando…» mientras la cola la manda, «Enviada» solo cuando el
 * servidor confirmó (docs/05 principio 4) y, sin señal o tras un intento fallido, que quedó guardada
 * y se enviará sola.
 */
export function ConfirmacionEnvio({ capturaId, nombre, volverA, volverTexto }: { capturaId: string; nombre: string; volverA: string; volverTexto: string }) {
  const captura = useCapturaLocal(capturaId)
  const enLinea = useEnLinea()
  const m = mensajeDe(captura, enLinea, nombre)
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => titulo.current?.focus(), [])
  return (
    <section aria-labelledby="titulo-confirmacion" className="flex flex-col gap-5 py-4 text-lg">
      <div role="status" className={`flex flex-col items-center gap-3 rounded-2xl p-6 text-center ${m.clases}`}>
        <Icono nombre={m.icono} className="size-12" />
        <h2 id="titulo-confirmacion" ref={titulo} tabIndex={-1} className="font-titulo text-3xl font-extrabold focus-visible:outline-3 focus-visible:outline-tinta">
          {m.titulo}
        </h2>
        <p className="text-xl">{m.texto}</p>
      </div>
      <EnlaceBoton to={volverA} tamano="captura" ancho>
        <Icono nombre="hoy" className="size-6" />
        {volverTexto}
      </EnlaceBoton>
      {captura && captura.estado !== 'enviada' ? (
        <EnlaceBoton to="/centros/pendientes" variante="secundario" tamano="captura" ancho>
          <Icono nombre="pendiente" className="size-6" />
          Ver pendientes por enviar
        </EnlaceBoton>
      ) : null}
    </section>
  )
}

/** Al abrir una rutina que ya se envió o ya está en la cola: no se captura dos veces. */
export function EstadoCapturaGuardada({ captura, nombre, volverA, volverTexto }: { captura: CapturaLocal | null; nombre: string; volverA: string; volverTexto: string }) {
  const enviada = !captura || captura.estado === 'enviada'
  return (
    <section aria-labelledby="titulo-guardada" className="flex flex-col gap-5 py-4 text-lg">
      <div className={`flex flex-col items-center gap-3 rounded-2xl p-6 text-center ${enviada ? 'bg-verde-huevo text-tinta' : 'bg-yema text-yema-texto'}`}>
        <Icono nombre={enviada ? 'completo' : 'pendiente'} className="size-12" />
        <h2 id="titulo-guardada" className="font-titulo text-3xl font-extrabold">
          {enviada ? 'Ya se envió' : 'Ya está por enviar'}
        </h2>
        <p className="text-xl">
          {enviada ? `${nombre}: ${fraseEnviada(nombre)}` : `${nombre}: ${fraseGuardadaSinSenal(nombre)}`}
        </p>
      </div>
      <EnlaceBoton to={volverA} tamano="captura" ancho>
        {volverTexto}
      </EnlaceBoton>
      {!enviada ? (
        <EnlaceBoton to="/centros/pendientes" variante="secundario" tamano="captura" ancho>
          Ver pendientes por enviar
        </EnlaceBoton>
      ) : null}
    </section>
  )
}
