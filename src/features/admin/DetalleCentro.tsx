import { useCallback } from 'react'
import { Link } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { AreasCentro } from './AreasCentro'
import { ErrorCarga } from './Avisos'
import { DatosCentroFormulario } from './DatosCentroFormulario'
import { listarAreas, listarModulos, listarPlanSemanal, obtenerCentro } from './datosCatalogos'
import { ModulosCentro } from './ModulosCentro'
import { PlanSemanal } from './PlanSemanal'
import type { Area, CentroCatalogo, DiaPlan, ModuloCentro } from './tipos'
import { useCarga } from './useCarga'

interface DetalleDatos {
  centro: CentroCatalogo | null
  modulos: ModuloCentro[]
  areas: Area[]
  plan: DiaPlan[]
}

interface Props {
  cliente: SupabaseClient
  centroId: string
}

/** Detalle de un centro: sus datos, módulos (activar/desactivar), áreas y plan semanal. */
export function DetalleCentro({ cliente, centroId }: Props) {
  const cargar = useCallback(async (): Promise<DetalleDatos> => {
    const [centro, modulos, areas, plan] = await Promise.all([
      obtenerCentro(cliente, centroId),
      listarModulos(cliente, centroId),
      listarAreas(cliente, centroId),
      listarPlanSemanal(cliente, centroId),
    ])
    return { centro, modulos, areas, plan }
  }, [cliente, centroId])
  const { datos, cargando, error, recargar, fijar } = useCarga(cargar)

  const volver = (
    <Link
      to={{ search: '' }}
      className="inline-flex min-h-12 items-center gap-2 self-start rounded-xl px-2 font-semibold text-boton underline underline-offset-4 hover:text-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
    >
      <span aria-hidden="true">←</span>
      <span>Volver a la lista de centros</span>
    </Link>
  )

  if (cargando && !datos) return <Cargando texto="Cargando centro…" />
  if (error) {
    return (
      <div className="flex flex-col gap-4">
        {volver}
        <ErrorCarga mensaje={error} alReintentar={recargar} />
      </div>
    )
  }
  if (!datos?.centro) {
    return (
      <div className="flex flex-col gap-4">
        {volver}
        <EstadoVacio nota="No encontramos este centro" detalle="Puede que no tengas permiso para verlo o que ya no exista." />
      </div>
    )
  }

  const { centro, modulos, areas, plan } = datos
  const actualizar = (cambio: Partial<DetalleDatos>) => fijar((actual) => (actual ? { ...actual, ...cambio } : actual))
  // Con una función de cambio, dos guardados seguidos no se pisan.
  const cambiarModulos = (cambio: (actual: ModuloCentro[]) => ModuloCentro[]) =>
    fijar((actual) => (actual ? { ...actual, modulos: cambio(actual.modulos) } : actual))
  const cambiarAreas = (cambio: (actual: Area[]) => Area[]) =>
    fijar((actual) => (actual ? { ...actual, areas: cambio(actual.areas) } : actual))

  return (
    <div className="flex flex-col gap-6">
      {volver}
      <h2 className="font-titulo text-2xl font-bold text-tinta">
        {centro.nombre} <span className="font-normal text-tinta-2">({centro.codigo})</span>
      </h2>
      <DatosCentroFormulario cliente={cliente} centro={centro} alGuardar={(nuevo) => actualizar({ centro: nuevo })} />
      <ModulosCentro cliente={cliente} centroId={centro.id} modulos={modulos} alCambiar={cambiarModulos} />
      <AreasCentro cliente={cliente} centroId={centro.id} areas={areas} modulos={modulos} alCambiar={cambiarAreas} />
      <PlanSemanal cliente={cliente} centroId={centro.id} plan={plan} alGuardar={(nuevo) => actualizar({ plan: nuevo })} />
    </div>
  )
}
