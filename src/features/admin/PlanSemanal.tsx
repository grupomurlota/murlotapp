import { useId, useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Seccion } from '../../components/Seccion'
import { clasesCampo } from '../../components/estilosCampo'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from './Avisos'
import { guardarPlanSemanal, listarPlanSemanal } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { ACTIVIDADES_SUGERIDAS, DIAS_SEMANA, type DiaPlan } from './tipos'

interface Props {
  cliente: SupabaseClient
  centroId: string
  plan: DiaPlan[]
  alGuardar: (plan: DiaPlan[]) => void
  /** Falso si la persona está usando otra parte de la pantalla: solo hay un botón amarillo a la vez. */
  principal?: boolean
}

function valoresIniciales(plan: readonly DiaPlan[]): Record<number, string> {
  return Object.fromEntries(DIAS_SEMANA.map((d) => [d.valor, plan.find((p) => p.dia_semana === d.valor)?.actividad ?? '']))
}

/** Actividad principal de cada día de la semana en el centro (7 días editables). */
export function PlanSemanal({ cliente, centroId, plan, alGuardar, principal = true }: Props) {
  const id = useId()
  const idSugerencias = `${id}-sugerencias`
  const [valores, setValores] = useState<Record<number, string>>(() => valoresIniciales(plan))
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [tocado, setTocado] = useState(false)
  /** Lo que hay escrito ahora mismo, para comparar cuando termina de guardar. */
  const escrito = useRef(valores)
  useSinGuardar(tocado)

  const fijarValores = (nuevos: Record<number, string>) => {
    escrito.current = nuevos
    setValores(nuevos)
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setGuardando(true)
    setError(null)
    setExito(null)
    try {
      await guardarPlanSemanal(cliente, centroId, plan, valores)
      // Se vuelve a leer para quedar igual que la base (incluso si algún día no se guardó).
      const nuevo = await listarPlanSemanal(cliente, centroId)
      alGuardar(nuevo)
      // Los días que se cambiaron mientras se guardaba se quedan como los dejó la persona.
      const base = valoresIniciales(nuevo)
      const despues = DIAS_SEMANA.map((d) => d.valor).filter((dia) => escrito.current[dia] !== valores[dia])
      fijarValores({ ...base, ...Object.fromEntries(despues.map((dia) => [dia, escrito.current[dia]])) })
      setTocado(despues.length > 0)
      setExito(despues.length > 0 ? 'Guardamos el plan semanal. Falta guardar lo que cambiaste después.' : 'Guardamos el plan semanal.')
    } catch (e) {
      // Los días se guardan uno por uno: si uno falla, los anteriores ya quedaron. Se vuelve a leer
      // el plan para que el siguiente intento compare contra lo que de verdad hay en la base (y no
      // repita un insert o un delete que ya pasó). Lo escrito en el formulario no se pierde.
      try {
        alGuardar(await listarPlanSemanal(cliente, centroId))
      } catch {
        // Sin señal no se puede releer; el mensaje de abajo ya dice qué pasó.
      }
      setError(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Seccion titulo="Plan semanal" detalle="La actividad principal de cada día. Deja vacío el día que no tenga una fija.">
      <form
        onSubmit={guardar}
        onChange={() => {
          setTocado(true)
          setExito(null)
        }}
        noValidate
        aria-label="Plan semanal"
        className="flex flex-col gap-4"
      >
        <datalist id={idSugerencias}>
          {ACTIVIDADES_SUGERIDAS.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <div className="grid gap-x-10 gap-y-2 md:grid-cols-2">
          {DIAS_SEMANA.map((d) => (
            <div key={d.valor} className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2">
              <label htmlFor={`${id}-${d.valor}`} className="text-base font-bold">
                {d.nombre}
              </label>
              <input
                id={`${id}-${d.valor}`}
                list={idSugerencias}
                maxLength={80}
                autoComplete="off"
                value={valores[d.valor] ?? ''}
                onChange={(e) => fijarValores({ ...escrito.current, [d.valor]: e.target.value })}
                className={clasesCampo({ tamano: 'normal' })}
              />
            </div>
          ))}
        </div>
        <AvisosGuardado error={error} exito={exito} />
        <Boton
          type="submit"
          variante={tocado && principal ? 'primario' : 'secundario'}
          className="max-sm:w-full sm:self-start"
          ocupado={guardando}
          textoOcupado="Guardando…"
        >
          Guardar plan semanal
        </Boton>
      </form>
    </Seccion>
  )
}
