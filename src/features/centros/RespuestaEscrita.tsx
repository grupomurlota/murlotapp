import { useRef, useState } from 'react'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista } from '../../components/FilaLista'
import { claveBorrador, guardarBorrador, type RespuestaSinEnviar } from '../casos/borradores'

interface Props {
  respuesta: RespuestaSinEnviar
  /** `auth.uid()` de quien la escribió. */
  uid: string
  /** Trabaja en más de un centro: el caso solo se abre desde el suyo. */
  variosCentros?: boolean
  alDescartar: () => void
}

/**
 * Una respuesta a un cliente escrita y sin enviar (RF-POR-04). Se envía desde su caso, que pide señal. Aquí se puede leer
 * sin señal y descartar: si el caso ya se cerró, no hay otro lugar para quitarla.
 */
export function RespuestaEscrita({ respuesta: { casoId, texto }, uid, variosCentros = false, alDescartar }: Props) {
  const boton = useRef<HTMLButtonElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [fallo, setFallo] = useState(false)

  const descartar = () => {
    if (guardarBorrador(claveBorrador(uid, casoId), null)) alDescartar()
    else setFallo(true)
  }

  return (
    <FilaLista
      como="article"
      huevo="a_medias"
      titulo="Respuesta a un cliente"
      nivel={3}
      detalle={<span className="line-clamp-3 wrap-anywhere">{texto}</span>}
      masDetalle={`Con señal, abre el caso y toca «Enviar respuesta».${variosCentros ? ' Si no aparece, cambia de centro arriba.' : ''}`}
    >
      <div className="flex flex-col gap-3">
        <EnlaceBoton to={`/centros/clientes/${encodeURIComponent(casoId)}`} variante="secundario" tamano="captura" ancho>
          Abrir el caso
        </EnlaceBoton>
        {confirmando ? (
          <Confirmar
            pregunta="¿Descartar esta respuesta?"
            textoConfirmar="Sí, descartar"
            textoCancelar="No, conservarla"
            tamano="captura"
            error={fallo ? 'No pudimos descartarla. Inténtalo de nuevo.' : null}
            disparador={boton}
            alConfirmar={descartar}
            alCancelar={() => {
              setFallo(false)
              setConfirmando(false)
            }}
          >
            Lo que escribiste se borra de tu celular y no se envía. No se puede deshacer.
          </Confirmar>
        ) : (
          <Boton ref={boton} variante="enlace" tamano="captura" className="self-start" onClick={() => setConfirmando(true)}>
            Descartar <span className="sr-only">la respuesta a un cliente</span>
          </Boton>
        )}
      </div>
    </FilaLista>
  )
}
