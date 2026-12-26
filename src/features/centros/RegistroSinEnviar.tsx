import { useRef, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { nombreEstado, type CambioIncidencia, type Incidencia } from '../../lib/dominio/incidencias'
import { TIPO_INCIDENCIA, type EnvioCola, type PayloadRegistro } from '../../lib/offline/db'
import { descartarRegistro, reenviarRegistro } from '../../lib/offline/pendientesCentro'
import { cuandoFue } from './formatoHora'

interface Props {
  envio: EnvioCola
  centro: string
  /** El pendiente que se agregó o al que se le hizo el cambio. Falta si el celular no lo tiene. */
  pendiente?: Incidencia
  /** Un cambio que no puede salir porque su pendiente no ha llegado al servidor. */
  espera?: boolean
}

/** Qué se cambió, en palabras. */
function describirCambio(c: CambioIncidencia, pendiente?: Incidencia): string {
  return [
    c.estado ? `Estado: ${nombreEstado(pendiente?.categoria ?? 'otra', c.estado)}` : null,
    c.prioridad ? `Prioridad: ${c.prioridad}` : null,
    c.le_toca_a ? 'Cambió a quién le toca' : null,
    c.nota ? `Nota: ${c.nota}` : null,
  ]
    .filter(Boolean)
    .join('. ')
}

/**
 * Un pendiente del centro, o un cambio, que falta por enviar. Mientras espera no se puede descartar. Si el servidor lo
 * rechazó dice por qué y se puede enviar otra vez, sin la foto si el problema fue ella, o descartar. Antes de borrar
 * algo, pregunta.
 */
export function RegistroSinEnviar({ envio, centro, pendiente, espera = false }: Props) {
  const boton = useRef<HTMLButtonElement>(null)
  const botonSinFoto = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState<'descartar' | 'sinFoto' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState(false)
  const esAlta = envio.tipo === TIPO_INCIDENCIA
  const conError = envio.estado === 'error'
  const titulo = pendiente?.texto ?? 'Pendiente del centro'
  const nombre = esAlta ? `el pendiente «${titulo}»` : `el cambio a «${titulo}»`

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

  const preguntar = (que: typeof confirmando) => {
    setFallo(false)
    setConfirmando(que)
  }

  return (
    <FilaLista
      como="article"
      huevo="por_enviar"
      titulo={<span className="wrap-anywhere">{titulo}</span>}
      nivel={3}
      detalle={`${esAlta ? 'Pendiente del centro' : 'Cambio a un pendiente del centro'}, ${centro}`}
      masDetalle={
        <>
          {esAlta ? null : <span className="block wrap-anywhere">{describirCambio((envio.payload as PayloadRegistro).fila as unknown as CambioIncidencia, pendiente)}</span>}
          {conError ? (
            <Insignia estado="alerta" icono="error" texto="Con error" />
          ) : (
            <span className="text-tinta">{envio.estado === 'enviando' ? 'Enviando…' : 'Por enviar'}</span>
          )}
          <span className="block">Guardado {cuandoFue(envio.creadoEn)}</span>
          {!conError && espera ? <span className="block">Espera a que se envíe su pendiente.</span> : null}
          {!conError && envio.ultimoError ? <span className="block">{envio.ultimoError}</span> : null}
        </>
      }
    >
      {conError ? (
        <div className="flex flex-col gap-3">
          <p className="text-lg font-semibold leading-snug text-error">{envio.ultimoError ?? 'No se pudo enviar.'}</p>
          <Boton variante="secundario" tamano="captura" ancho disabled={ocupado} onClick={() => void hacer(() => reenviarRegistro(envio.id))}>
            Enviar otra vez <span className="sr-only">{nombre}</span>
          </Boton>
          {confirmando === 'sinFoto' ? (
            <Confirmar
              pregunta={`¿Enviar ${nombre} sin foto?`}
              textoConfirmar="Sí, enviar sin foto"
              textoCancelar="No, conservarla"
              tamano="captura"
              ocupado={ocupado}
              textoOcupado="Enviando…"
              error={fallo ? 'No pudimos hacerlo. Inténtalo de nuevo.' : null}
              disparador={botonSinFoto}
              alConfirmar={() => void hacer(() => reenviarRegistro(envio.id, { sinFoto: true }))}
              alCancelar={() => preguntar(null)}
            >
              La foto se borra de tu celular. No se puede deshacer.
            </Confirmar>
          ) : envio.fotoRechazada ? (
            <Boton ref={botonSinFoto} variante="secundario" tamano="captura" ancho disabled={ocupado} onClick={() => preguntar('sinFoto')}>
              Enviar sin foto <span className="sr-only">{nombre}</span>
            </Boton>
          ) : null}
          {confirmando === 'descartar' ? (
            <Confirmar
              pregunta={`¿Descartar ${nombre}?`}
              textoConfirmar="Sí, descartar"
              textoCancelar="No, conservarlo"
              tamano="captura"
              ocupado={ocupado}
              textoOcupado="Descartando…"
              error={fallo ? 'No pudimos descartarlo. Inténtalo de nuevo.' : null}
              disparador={boton}
              alConfirmar={() => void hacer(() => descartarRegistro(envio.id))}
              alCancelar={() => preguntar(null)}
            >
              {esAlta
                ? 'Se borra de tu celular con su foto y los cambios que le hayas hecho, y no se envía. No se puede deshacer.'
                : 'El cambio se borra de tu celular y el pendiente se queda como estaba. No se puede deshacer.'}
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
      ) : null}
    </FilaLista>
  )
}
