import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Boton } from '../../components/Boton'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from '../admin/Avisos'
import { useConservarFoco, useFocoAlAbrir } from '../admin/useFocoFormulario'
import { mensajeErrorClientes } from './datosClientes'

interface Props {
  titulo: string
  textoGuardar: string
  /** Revisa lo escrito. Regresa cómo guardarlo, o nulo si falta algo (y ya lo señaló). */
  preparar: (formulario: HTMLFormElement) => (() => Promise<void>) | null
  alCancelar: () => void
  /** El botón que lo abrió: recibe el foco al cerrar. */
  disparador: RefObject<HTMLElement | null>
  children: ReactNode
}

/** Lo común de los formularios de Clientes: guardar, decir qué falló sin perder lo escrito y cancelar. */
export function MarcoFormulario({ titulo, textoGuardar, preparar, alCancelar, disparador, children }: Props) {
  const formulario = useRef<HTMLFormElement>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  useFocoAlAbrir(formulario, disparador)
  const recordarFoco = useConservarFoco(formulario, guardando)

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setError(null)
    const guardar = preparar(evento.currentTarget)
    if (!guardar) return
    recordarFoco()
    setGuardando(true)
    try {
      await guardar()
    } catch (e) {
      setError(mensajeErrorClientes(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Tarjeta titulo={titulo} nivel={3} como="div">
      <form ref={formulario} onSubmit={(e) => void enviar(e)} onChange={() => setTocado(true)} noValidate aria-label={titulo} className="flex flex-col gap-4">
        {/* Al guardar se cierra: mientras tanto no se puede escribir, para que nada se pierda. */}
        <fieldset disabled={guardando} className="flex min-w-0 flex-col gap-4">
          {children}
        </fieldset>
        <AvisosGuardado error={error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton type="submit" ocupado={guardando} textoOcupado="Guardando…">
            {textoGuardar}
          </Boton>
          <Boton variante="secundario" onClick={alCancelar} disabled={guardando}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  )
}
