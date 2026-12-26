import { useId, useRef, useState, type FormEvent } from 'react'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { MensajeCampo } from '../../components/MensajeCampo'
import type { VarianteBoton } from '../../components/estilosBoton'
import { LARGO_MENSAJE } from '../../lib/dominio/casos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { nuevoId } from '../centros/captura/logica'
import { guardarBorrador, leerBorrador, type Intento } from './borradores'
import { mensajeErrorCaso, type FotoNueva } from './enviar'
import { FotosMensaje } from './FotosMensaje'

export interface MensajeNuevo {
  id: string
  texto: string
  fotos: FotoNueva[]
}

interface Props {
  etiqueta: string
  ayuda?: string
  textoEnviar: string
  /** Lo que se lee al terminar. */
  exito: string
  usted?: boolean
  conFotos?: boolean
  variante?: VarianteBoton
  /** Con ella, el texto se guarda en el celular hasta que se envía (`claveBorrador`). */
  clave?: string
  enviar: (mensaje: MensajeNuevo) => Promise<void>
}

/**
 * Escribir y enviar un mensaje o una nota de un caso. Pide señal: no pasa por la cola de envíos. Si falla, lo escrito y
 * las fotos se quedan; enviar otra vez lo mismo lleva el mismo identificador, y si cambió, uno nuevo.
 */
export function FormularioMensaje({ etiqueta, ayuda, textoEnviar, exito, usted = false, conFotos = true, variante, clave, enviar }: Props) {
  const id = useId()
  const [guardado] = useState(() => leerBorrador(clave))
  const [texto, setTexto] = useState(guardado?.texto ?? '')
  const [fotos, setFotos] = useState<FotoNueva[]>([])
  const [procesando, setProcesando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [falta, setFalta] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState(false)
  const [enCelular, setEnCelular] = useState(guardado !== null)
  const intento = useRef<Intento | null>(guardado?.intento ?? null)
  const hayTexto = texto.trim() !== ''
  useSinGuardar((hayTexto && !enCelular) || fotos.length > 0 || enviando)

  const escribir = (nuevo: string) => {
    setTexto(nuevo)
    setFalta(false)
    setHecho(false)
    setEnCelular(guardarBorrador(clave, { texto: nuevo, intento: intento.current }))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    if (enviando || procesando) return
    setError(null)
    setHecho(false)
    if (!hayTexto && fotos.length === 0) {
      setFalta(true)
      document.getElementById(`${id}-texto`)?.focus()
      return
    }
    const firma = JSON.stringify([texto.trim(), fotos.map((f) => f.id)])
    if (intento.current?.firma !== firma) intento.current = { firma, id: nuevoId() }
    guardarBorrador(clave, { texto, intento: intento.current })
    setEnviando(true)
    try {
      await enviar({ id: intento.current.id, texto: texto.trim(), fotos })
      intento.current = null
      guardarBorrador(clave, null)
      setTexto('')
      setFotos([])
      setEnCelular(false)
      setHecho(true)
    } catch (fallo) {
      setError(mensajeErrorCaso(fallo, usted))
    } finally {
      setEnviando(false)
    }
  }

  const queFalta = !conFotos ? 'Escribe la nota.' : usted ? 'Escriba un mensaje o agregue una foto.' : 'Escribe un mensaje o agrega una foto.'
  return (
    <form noValidate onSubmit={(e) => void alEnviar(e)} className="flex flex-col gap-4">
      <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-4">
        <CampoTexto
          id={`${id}-texto`}
          etiqueta={etiqueta}
          tipo="multilinea"
          obligatorio
          maxLength={LARGO_MENSAJE}
          ayuda={ayuda}
          valor={texto}
          onCambio={escribir}
          errores={falta ? [queFalta] : []}
        />
        {conFotos ? (
          <FotosMensaje
            id={`${id}-fotos`}
            fotos={fotos}
            onCambio={(cambio) => {
              setFotos(cambio)
              setFalta(false)
              setHecho(false)
            }}
            procesando={procesando}
            onProcesando={setProcesando}
          />
        ) : null}
      </fieldset>
      {clave && hayTexto && enCelular ? (
        <p className="text-lg leading-snug text-tinta-2">
          Sin enviar. El texto está guardado en tu celular{fotos.length > 0 ? '; las fotos, no' : ''}.
        </p>
      ) : null}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
      <Boton type="submit" variante={variante} tamano="captura" ancho ocupado={enviando || procesando} textoOcupado={procesando ? 'Preparando foto…' : conFotos ? 'Enviando…' : 'Guardando…'}>
        {textoEnviar}
      </Boton>
      <p role="status" className="text-lg leading-snug font-bold text-exito empty:hidden">
        {hecho ? exito : null}
      </p>
    </form>
  )
}
