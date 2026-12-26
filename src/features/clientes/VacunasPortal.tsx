import { useCallback, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { useCarga } from '../admin/useCarga'
import { aprobarVacunas, cargarPlanPortal, mensajeErrorClientes } from './datosClientes'

interface Props {
  cliente: SupabaseClient
  aprobadas: boolean
  /** Vuelve a leer todo después de un cambio. */
  recargar: () => void
}

const cuando = (semana: number) => (semana === 0 ? 'La primera semana' : semana === 1 ? 'A la semana de edad' : `A las ${semana} semanas de edad`)

/** Lo único que decide el MVZ de red en Apertura del portal: si los clientes ven las próximas vacunas de sus granjas (RF-POR-09). */
export function VacunasPortal({ cliente, aprobadas, recargar }: Props) {
  const cargar = useCallback(() => cargarPlanPortal(cliente), [cliente])
  const { datos: plan, error: errorPlan, recargar: recargarPlan } = useCarga(cargar)
  const [preguntando, setPreguntando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const disparador = useRef<HTMLButtonElement>(null)

  async function cambiar() {
    setOcupado(true)
    setError(null)
    try {
      await aprobarVacunas(cliente, !aprobadas)
      setPreguntando(false)
      setExito(aprobadas ? 'Los clientes ya no ven las próximas vacunas.' : 'Los clientes ya ven las próximas vacunas.')
      recargar()
    } catch (e) {
      setError(mensajeErrorClientes(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Seccion titulo="Próximas vacunas" accion={<InsigniaActivo activo={aprobadas} textoActivo="Se ven" textoInactivo="No se ven" />}>
      <AvisosGuardado error={null} exito={exito} />
      <p className="max-w-prose text-base text-tinta-2">
        Cada productor ve en su granja hasta tres vacunas, con su fecha. Salen del plan de vacunación activo y de la fecha de nacimiento de sus aves.
      </p>
      {errorPlan ? <ErrorCarga mensaje={errorPlan} alReintentar={recargarPlan} /> : null}
      {plan === null ? (
        errorPlan ? null : <Cargando texto="Cargando el plan de vacunación…" />
      ) : plan.length === 0 ? (
        <p className="max-w-prose text-base">El plan no tiene vacunas para todas las líneas: los clientes no verían ninguna.</p>
      ) : (
        <ListaFilas aria-label="Plan de vacunación que ven los clientes">
          {plan.map((v, i) => (
            <FilaLista key={i} titulo={v.nombre} detalle={cuando(v.semana_edad)} />
          ))}
        </ListaFilas>
      )}
      {preguntando ? (
        <Confirmar
          pregunta={aprobadas ? '¿Dejar de mostrar las próximas vacunas?' : '¿Mostrar las próximas vacunas a los clientes?'}
          textoConfirmar={aprobadas ? 'Sí, dejar de mostrarlas' : 'Sí, mostrarlas'}
          peligro={aprobadas}
          ocupado={ocupado}
          error={error}
          alConfirmar={() => void cambiar()}
          alCancelar={() => {
            setError(null)
            setPreguntando(false)
          }}
          disparador={disparador}
        >
          {aprobadas ? 'Los productores ya no las verán en el portal.' : 'Al confirmar, apruebas el plan de vacunación activo para los clientes.'}
        </Confirmar>
      ) : null}
      {/* Sin haber leído el plan no se aprueba; dejar de mostrarlo sí se puede. */}
      <div hidden={preguntando || (!aprobadas && plan === null)}>
        <Boton
          ref={disparador}
          variante="secundario"
          onClick={() => {
            setExito(null)
            setPreguntando(true)
          }}
        >
          {aprobadas ? 'Dejar de mostrarlas' : 'Mostrarlas a los clientes'}
        </Boton>
      </div>
    </Seccion>
  )
}
