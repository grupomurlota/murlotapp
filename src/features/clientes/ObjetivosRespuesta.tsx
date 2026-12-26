import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { CATEGORIAS_CASO, NOMBRE_CATEGORIA_CASO, type CategoriaCaso } from '../../lib/dominio/casos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from '../admin/Avisos'
import { mensajeErrorCaso } from '../casos/enviar'
import { aEntero } from './datosClientes'
import { guardarObjetivos, type Bandeja } from './datosCasos'

interface Props {
  cliente: SupabaseClient
  objetivos: Bandeja['objetivos']
  alGuardar: () => void
}

/** Horas para la primera respuesta de cada categoría (RF-POR-05). Solo Dirección. */
export function ObjetivosRespuesta({ cliente, objetivos, alGuardar }: Props) {
  /** Solo lo que se tocó; lo demás se lee de la base. */
  const [escritas, setEscritas] = useState<Partial<Record<CategoriaCaso, string>>>({})
  const [intentado, setIntentado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const guardado = (c: CategoriaCaso) => objetivos.get(c)?.toString() ?? ''
  const valor = (c: CategoriaCaso) => escritas[c] ?? guardado(c)
  useSinGuardar(CATEGORIAS_CASO.some((c) => valor(c) !== guardado(c)))
  const mal = (c: CategoriaCaso) => valor(c).trim() !== '' && !aEntero(valor(c))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setIntentado(true)
    setError(null)
    setExito(null)
    const primera = CATEGORIAS_CASO.find(mal)
    if (primera) {
      document.getElementById(`objetivo-${primera}`)?.focus()
      return
    }
    setGuardando(true)
    try {
      await guardarObjetivos(cliente, CATEGORIAS_CASO.map((c) => ({ categoria: c, horas: aEntero(valor(c)) })))
      setExito('Guardamos los tiempos.')
      alGuardar()
    } catch (fallo) {
      setError(mensajeErrorCaso(fallo, false))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form noValidate onSubmit={(e) => void enviar(e)} className="flex max-w-2xl flex-col gap-4 pt-1">
      <p className="text-base leading-snug">En horas, contando noches y fines de semana. Lo que dejes vacío queda sin definir.</p>
      <fieldset disabled={guardando} className="grid min-w-0 gap-4 md:grid-cols-2">
        {CATEGORIAS_CASO.map((c) => (
          <CampoTexto
            key={c}
            id={`objetivo-${c}`}
            etiqueta={NOMBRE_CATEGORIA_CASO[c]}
            tamano="normal"
            inputMode="numeric"
            autoComplete="off"
            valor={valor(c)}
            onCambio={(v) => {
              setEscritas((antes) => ({ ...antes, [c]: v }))
              setExito(null)
            }}
            errores={intentado && mal(c) ? ['Escribe un número entero de horas o déjalo vacío.'] : []}
          />
        ))}
      </fieldset>
      <AvisosGuardado error={error} exito={exito} />
      <div>
        <Boton type="submit" variante="secundario" ocupado={guardando} textoOcupado="Guardando…">
          Guardar tiempos
        </Boton>
      </div>
    </form>
  )
}
