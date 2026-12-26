import { useRef, useState } from 'react'
import { Boton } from '../../components/Boton'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista } from '../../components/FilaLista'
import { Insignia } from '../../components/Insignia'
import { nombreEstado, type CambioIncidencia, type Incidencia } from '../../lib/dominio/incidencias'
import { TIPO_DATO_REVISADO, TIPO_INCIDENCIA, TIPO_VISITA, TIPO_VISITA_SALIDA, type EnvioCola, type PayloadRegistro } from '../../lib/offline/db'
import { descartarRegistro, reenviarRegistro } from '../../lib/offline/pendientesCentro'
import { cuandoFue, horaDe } from './formatoHora'

interface Props {
  envio: EnvioCola
  centro: string
  /** El pendiente que se agregó o al que se le hizo el cambio. Falta si el celular no lo tiene. */
  pendiente?: Incidencia
  /** No puede salir porque su pendiente, o su entrada, no ha llegado al servidor. */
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

interface Palabras {
  titulo: string
  /** Qué se hizo, junto al centro. */
  que: string
  /** Lo que se anotó. */
  mas?: string
  /** Para los botones y las preguntas: «Descartar la visita de las 10:40». */
  nombre: string
  espera: string
  /** Qué pasa al descartarlo. */
  alDescartar: string
}

/** Cómo se dice cada registro. De una visita va la hora, nunca el nombre: esta lista la pueden ver otras personas. */
function enPalabras(envio: EnvioCola, pendiente?: Incidencia): Palabras {
  const { fila } = envio.payload as PayloadRegistro
  const espera = 'Espera a que se envíe su pendiente.'
  if (envio.tipo === TIPO_VISITA) {
    const hora = horaDe(String(fila.entro_en))
    return { titulo: 'Visita al centro', que: `Entró a las ${hora}`, nombre: `la visita de las ${hora}`, espera, alDescartar: 'Se borra de tu celular con su salida, y no se envía. No se puede deshacer.' }
  }
  if (envio.tipo === TIPO_VISITA_SALIDA) {
    const hora = horaDe(String(fila.salio_en))
    return {
      titulo: 'Visita al centro', que: `Salió a las ${hora}`, nombre: `la salida de las ${hora}`, espera: 'Espera a que se envíe su entrada.',
      alDescartar: 'La salida se borra de tu celular y la visita se queda sin salida anotada. No se puede deshacer.',
    }
  }
  if (envio.tipo === TIPO_DATO_REVISADO) {
    return {
      titulo: 'Dato por revisar', que: 'Está bien así', mas: String(fila.motivo), nombre: 'lo que escribiste', espera,
      alDescartar: 'Se borra de tu celular y el dato vuelve a salir para revisarlo. No se puede deshacer.',
    }
  }
  const titulo = pendiente?.texto ?? 'Pendiente del centro'
  return envio.tipo === TIPO_INCIDENCIA
    ? {
        titulo, que: 'Pendiente del centro', nombre: `el pendiente «${titulo}»`, espera,
        alDescartar: 'Se borra de tu celular con su foto y los cambios que le hayas hecho, y no se envía. No se puede deshacer.',
      }
    : {
        titulo, que: 'Cambio a un pendiente del centro', mas: describirCambio(fila as unknown as CambioIncidencia, pendiente), nombre: `el cambio a «${titulo}»`, espera,
        alDescartar: 'El cambio se borra de tu celular y el pendiente se queda como estaba. No se puede deshacer.',
      }
}

/**
 * Un registro que falta por enviar: un pendiente del centro, un cambio, una visita, su salida o un dato revisado. Mientras espera no se puede descartar. Si el servidor lo
 * rechazó dice por qué y se puede enviar otra vez, sin la foto si el problema fue ella, o descartar. Antes de borrar
 * algo, pregunta.
 */
export function RegistroSinEnviar({ envio, centro, pendiente, espera = false }: Props) {
  const boton = useRef<HTMLButtonElement>(null)
  const botonSinFoto = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState<'descartar' | 'sinFoto' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState(false)
  const conError = envio.estado === 'error'
  const { titulo, que, mas, nombre, espera: porQueEspera, alDescartar } = enPalabras(envio, pendiente)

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
      detalle={`${que}, ${centro}`}
      masDetalle={
        <>
          {mas ? <span className="block wrap-anywhere">{mas}</span> : null}
          {conError ? (
            <Insignia estado="alerta" icono="error" texto="Con error" />
          ) : (
            <span className="text-tinta">{envio.estado === 'enviando' ? 'Enviando…' : 'Por enviar'}</span>
          )}
          <span className="block">Guardado {cuandoFue(envio.creadoEn)}</span>
          {!conError && espera ? <span className="block">{porQueEspera}</span> : null}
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
              textoCancelar="No, conservar"
              tamano="captura"
              ocupado={ocupado}
              textoOcupado="Descartando…"
              error={fallo ? 'No pudimos descartarlo. Inténtalo de nuevo.' : null}
              disparador={boton}
              alConfirmar={() => void hacer(() => descartarRegistro(envio.id))}
              alCancelar={() => preguntar(null)}
            >
              {alDescartar}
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
