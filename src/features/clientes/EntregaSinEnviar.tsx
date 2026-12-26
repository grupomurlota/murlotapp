import { useRef, useState, type ReactNode } from 'react'
import { Boton } from '../../components/Boton'
import { Confirmar } from '../../components/Confirmar'
import { Insignia } from '../../components/Insignia'
import type { EnvioCola, PayloadEntrega } from '../../lib/offline/db'
import { descartarEntrega, reenviarEntrega } from '../../lib/offline/entregasCentro'

/** En qué va el envío: «Por enviar», «Enviando…» o «Con error». */
export function EstadoEnvioEntrega({ envio }: { envio: EnvioCola }) {
  if (envio.estado === 'error') return <Insignia estado="alerta" icono="error" texto="Con error" />
  return <span className="block text-tinta">{envio.estado === 'enviando' ? 'Enviando…' : 'Por enviar'}</span>
}

/**
 * Lo que se puede hacer con una entrega que no ha llegado al servidor. Mientras espera, solo dice qué pasó la última
 * vez. Si se rechazó dice por qué, y se corrige, se envía otra vez, sin las fotos si el problema fueron ellas, o se
 * descarta. Antes de borrar algo, pregunta. `corregir` es el botón o el enlace para corregirla, si se puede.
 */
export function EntregaSinEnviar({ envio, corregir }: { envio: EnvioCola; corregir?: ReactNode }) {
  const boton = useRef<HTMLButtonElement>(null)
  const botonSinFotos = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState<'descartar' | 'sinFotos' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState(false)
  const nombre = `la entrega de ${(envio.payload as PayloadEntrega).entrega.nombre}`

  if (envio.estado !== 'error') return envio.ultimoError ? <p className="text-lg leading-snug">{envio.ultimoError}</p> : null

  const hacer = async (accion: () => Promise<void>) => {
    if (ocupado) return
    setOcupado(true)
    setFallo(false)
    try {
      await accion()
      setConfirmando(null)
    } catch {
      setFallo(true)
    } finally {
      setOcupado(false)
    }
  }

  const preguntar = (que: 'descartar' | 'sinFotos' | null) => {
    setFallo(false)
    setConfirmando(que)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg font-semibold leading-snug text-error">{envio.ultimoError ?? 'No se pudo enviar.'}</p>
      {corregir}
      <Boton variante="secundario" tamano="captura" ancho disabled={ocupado} onClick={() => void hacer(() => reenviarEntrega(envio.id))}>
        Enviar otra vez <span className="sr-only">{nombre}</span>
      </Boton>
      {confirmando === 'sinFotos' ? (
        <Confirmar
          pregunta={`¿Enviar ${nombre} sin fotos?`}
          textoConfirmar="Sí, enviar sin fotos"
          textoCancelar="No, conservarlas"
          tamano="captura"
          ocupado={ocupado}
          textoOcupado="Enviando…"
          error={fallo ? 'No pudimos hacerlo. Inténtalo de nuevo.' : null}
          disparador={botonSinFotos}
          alConfirmar={() => void hacer(() => reenviarEntrega(envio.id, { sinFotos: true }))}
          alCancelar={() => preguntar(null)}
        >
          Las fotos que agregaste se borran de tu celular. No se puede deshacer.
        </Confirmar>
      ) : envio.fotoRechazada ? (
        <Boton ref={botonSinFotos} variante="secundario" tamano="captura" ancho disabled={ocupado} onClick={() => preguntar('sinFotos')}>
          Enviar sin fotos <span className="sr-only">{nombre}</span>
        </Boton>
      ) : null}
      {confirmando === 'descartar' ? (
        <Confirmar
          pregunta={`¿Descartar lo que registraste de ${nombre}?`}
          textoConfirmar="Sí, descartar"
          textoCancelar="No, conservarlo"
          tamano="captura"
          ocupado={ocupado}
          textoOcupado="Descartando…"
          error={fallo ? 'No pudimos descartarlo. Inténtalo de nuevo.' : null}
          disparador={boton}
          alConfirmar={() => void hacer(() => descartarEntrega(envio.id))}
          alCancelar={() => preguntar(null)}
        >
          Se borra de tu celular con sus fotos y no se envía. No se puede deshacer.
        </Confirmar>
      ) : (
        <>
          {fallo && !confirmando ? <p className="text-lg leading-snug">No pudimos hacerlo. Inténtalo de nuevo.</p> : null}
          <Boton
            ref={boton}
            variante="enlace"
            tamano="captura"
            className="self-start"
            onClick={() => preguntar('descartar')}
          >
            Descartar <span className="sr-only">{nombre}</span>
          </Boton>
        </>
      )}
    </div>
  )
}
