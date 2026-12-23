import { useId, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisoError, AvisoExito } from './Avisos'
import { CampoTexto } from './Campos'
import { guardarPlanSemanal, listarPlanSemanal } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { ACTIVIDADES_SUGERIDAS, DIAS_SEMANA, type DiaPlan } from './tipos'

interface Props {
  cliente: SupabaseClient
  centroId: string
  plan: DiaPlan[]
  alGuardar: (plan: DiaPlan[]) => void
}

function valoresIniciales(plan: readonly DiaPlan[]): Record<number, string> {
  return Object.fromEntries(DIAS_SEMANA.map((d) => [d.valor, plan.find((p) => p.dia_semana === d.valor)?.actividad ?? '']))
}

/** Actividad principal de cada día de la semana en el centro (7 días editables). */
export function PlanSemanal({ cliente, centroId, plan, alGuardar }: Props) {
  const idSugerencias = useId()
  const [valores, setValores] = useState<Record<number, string>>(() => valoresIniciales(plan))
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)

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
      setValores(valoresIniciales(nuevo))
      setTocado(false)
      setExito('Guardamos el plan semanal.')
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
    <Tarjeta titulo="Plan semanal">
      <form onSubmit={guardar} onChange={() => setTocado(true)} noValidate aria-label="Plan semanal" className="flex flex-col gap-4">
        <p className="text-base text-tinta-2">Escribe la actividad principal de cada día. Deja el día vacío si no tiene una actividad fija.</p>
        <datalist id={idSugerencias}>
          {ACTIVIDADES_SUGERIDAS.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {DIAS_SEMANA.map((d) => (
            <CampoTexto
              key={d.valor}
              etiqueta={d.nombre}
              list={idSugerencias}
              maxLength={80}
              value={valores[d.valor] ?? ''}
              onChange={(e) => setValores((v) => ({ ...v, [d.valor]: e.target.value }))}
            />
          ))}
        </div>
        <AvisoError mensaje={error} />
        <AvisoExito mensaje={exito} />
        <Boton type="submit" className="self-start" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar plan semanal'}
        </Boton>
      </form>
    </Tarjeta>
  )
}
