import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { FilaLista } from '../../components/FilaLista'
import { MensajeCampo } from '../../components/MensajeCampo'
import { describirPorRevisar, type GrupoPorRevisar } from '../../lib/dominio/datosPorRevisar'
import { useSinGuardar } from '../../lib/useSinGuardar'

interface Props {
  grupo: GrupoPorRevisar
  /** El nombre del centro, donde se ven varios. */
  centro?: string
  nivel: 2 | 3
  /** Se está escribiendo por qué está bien. */
  abierta: boolean
  alAbrir: () => void
  alCancelar: () => void
  /** Regresa lo que salió mal; si se guardó, el renglón ya no está. */
  alGuardar: (motivo: string) => Promise<string | null>
  /** En Mando «Guardar» no es amarillo: ese botón es de las alertas. */
  enMando?: boolean
  /** Dónde se corrige. */
  children?: ReactNode
}

/** Un dato por revisar (RF-CEN-07): qué se vio y «Está bien así», que pide por qué. No es un regaño ni una alerta. */
export function FilaPorRevisar({ grupo, centro, nivel, abierta, alAbrir, alCancelar, alGuardar, enMando = false, children }: Props) {
  const id = useId()
  const campo = useRef<HTMLTextAreaElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const [motivo, setMotivo] = useState('')
  const [falta, setFalta] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useSinGuardar(abierta && motivo.trim() !== '')
  const tamano = enMando ? 'normal' : 'captura'
  const { titulo, detalle } = describirPorRevisar(grupo)

  // Al abrir, a escribir; al cancelar, de vuelta al botón que lo abrió.
  const estaba = useRef(abierta)
  useEffect(() => {
    if (abierta !== estaba.current) (abierta ? campo.current : boton.current)?.focus()
    estaba.current = abierta
  }, [abierta])

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (ocupado) return
    setFalta(!motivo.trim())
    if (!motivo.trim()) {
      campo.current?.focus()
      return
    }
    setOcupado(true)
    setError(null)
    setError(await alGuardar(motivo))
    setOcupado(false)
  }

  return (
    <FilaLista titulo={centro ? `${centro}. ${titulo}` : titulo} nivel={nivel} detalle={detalle}>
      <div className="flex flex-col items-start gap-3">
        {children}
        {abierta ? (
          <form noValidate onSubmit={(e) => void guardar(e)} className="flex w-full max-w-2xl flex-col gap-3">
            <CampoTexto
              ref={campo}
              id={`${id}-motivo`}
              etiqueta="¿Por qué está bien?"
              tipo="multilinea"
              renglones={2}
              obligatorio
              maxLength={300}
              tamano={tamano}
              ayuda="Por ejemplo: pesamos el alimento en costales completos."
              valor={motivo}
              onCambio={setMotivo}
              errores={falta && !motivo.trim() ? ['Escribe por qué está bien.'] : []}
            />
            <MensajeCampo id={`${id}-error`} tipo="error" tamano={tamano} mensajes={error ? [error] : []} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <Boton type="submit" variante={enMando ? 'secundario' : 'primario'} tamano={tamano} ocupado={ocupado} textoOcupado="Guardando…">
                Guardar
              </Boton>
              <Boton variante="enlace" tamano={tamano} disabled={ocupado} onClick={alCancelar}>
                Cancelar
              </Boton>
            </div>
          </form>
        ) : (
          <Boton ref={boton} variante="secundario" tamano={tamano} onClick={alAbrir}>
            <span>
              Está bien así<span className="sr-only">: {titulo}</span>
            </span>
          </Boton>
        )}
      </div>
    </FilaLista>
  )
}
