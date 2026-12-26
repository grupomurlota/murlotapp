import { useId, useRef, useState, type FormEvent } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { MensajeCampo } from '../../components/MensajeCampo'
import type { VarianteBoton } from '../../components/estilosBoton'
import { LARGO_MENSAJE } from '../../lib/dominio/casos'
import { t } from '../../lib/idioma/idioma'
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
  /**
   * Lo que quedó guardado con ese identificador, o nulo si no llegó; si llegó, también recarga la pantalla. Se pregunta
   * antes de enviar algo distinto de un intento que quedó sin respuesta, y después de reusar su identificador.
   */
  llego: (id: string) => Promise<{ texto: string; fotos?: readonly string[] } | null>
}

/**
 * Escribir y enviar un mensaje o una nota de un caso. Pide señal: no pasa por la cola de envíos. Si falla, lo escrito y
 * las fotos se quedan, y enviar otra vez lo mismo lleva el mismo identificador. Si cambió, primero se pregunta si lo
 * anterior llegó (`llego`): si llegó, no se envía y se dice; si no, lo nuevo ocupa su lugar. Si el anterior llegó justo
 * en medio, la base se queda con ese y también se dice.
 */
export function FormularioMensaje({ etiqueta, ayuda, textoEnviar, exito, usted = false, conFotos = true, variante, clave, enviar, llego }: Props) {
  const id = useId()
  const [guardado] = useState(() => leerBorrador(clave))
  const [texto, setTexto] = useState(guardado?.texto ?? '')
  const [fotos, setFotos] = useState<FotoNueva[]>([])
  const [procesando, setProcesando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [falta, setFalta] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState(false)
  /** El intento anterior sí llegó: lo escrito no se envió. */
  const [yaLlego, setYaLlego] = useState(false)
  const [enCelular, setEnCelular] = useState(guardado !== null)
  const intento = useRef<Intento | null>(guardado?.intento ?? null)
  const hayTexto = texto.trim() !== ''
  useSinGuardar((hayTexto && !enCelular) || fotos.length > 0 || enviando)

  const escribir = (nuevo: string) => {
    setTexto(nuevo)
    setFalta(false)
    setHecho(false)
    setYaLlego(false)
    setEnCelular(guardarBorrador(clave, { texto: nuevo, intento: intento.current }))
  }

  async function alEnviar(e: FormEvent) {
    e.preventDefault()
    if (enviando || procesando) return
    setError(null)
    setHecho(false)
    setYaLlego(false)
    if (!hayTexto && fotos.length === 0) {
      setFalta(true)
      document.getElementById(`${id}-texto`)?.focus()
      return
    }
    const firma = JSON.stringify([texto.trim(), fotos.map((f) => f.id)])
    const anterior = intento.current
    const avisarQueLlego = () => {
      intento.current = null
      guardarBorrador(clave, { texto, intento: null })
      setYaLlego(true)
    }
    setEnviando(true)
    try {
      if (anterior && anterior.firma !== firma) {
        if (await llego(anterior.id)) return avisarQueLlego()
        // Mismo identificador: si el anterior llegara tarde, no quedan los dos.
        intento.current = { firma, id: anterior.id, reusado: true }
      }
      const { id: idMensaje, reusado } = (intento.current ??= { firma, id: nuevoId() })
      guardarBorrador(clave, { texto, intento: intento.current })
      await enviar({ id: idMensaje, texto: texto.trim(), fotos })
      if (reusado) {
        const quedo = await llego(idMensaje)
        const esEste = quedo?.texto === texto.trim() && (quedo.fotos ?? []).length === fotos.length && fotos.every((f) => quedo.fotos?.some((ruta) => ruta.includes(f.id)))
        if (!esEste) return avisarQueLlego()
      }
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

  const queFalta = !conFotos ? 'Escribe la nota.' : usted ? t('Escriba un mensaje o agregue una foto.') : 'Escribe un mensaje o agrega una foto.'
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
              setYaLlego(false)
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
      {yaLlego ? (
        <Aviso tipo="atencion" tamano="captura" anunciar>
          {!conFotos
            ? 'Tu nota anterior sí se guardó. Revísala arriba y guarda esta solo si hace falta.'
            : usted
              ? t('Su mensaje anterior sí llegó. Revise la conversación y envíe este solo si hace falta.')
              : 'Tu respuesta anterior sí llegó. Revisa la conversación y envía esta solo si hace falta.'}
        </Aviso>
      ) : null}
      <MensajeCampo id={`${id}-error`} tipo="error" mensajes={error ? [error] : []} />
      <Boton type="submit" variante={variante} tamano="captura" ancho ocupado={enviando || procesando} textoOcupado={procesando ? t('Preparando foto…') : conFotos ? t('Enviando…') : 'Guardando…'}>
        {textoEnviar}
      </Boton>
      <p role="status" className="text-lg leading-snug font-bold text-exito empty:hidden">
        {hecho ? exito : null}
      </p>
    </form>
  )
}
