import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { clasesBoton } from '../../components/estilosBoton'
import { nombreCentro } from '../../lib/nombreCentro'
import { AreasCentro } from './AreasCentro'
import { ErrorCarga } from './Avisos'
import { DatosCentroFormulario } from './DatosCentroFormulario'
import { listarAreas, listarModulos, listarPlanSemanal, listarSocios, obtenerCentro } from './datosCatalogos'
import { InsigniaActivo } from './InsigniaActivo'
import { ModulosCentro } from './ModulosCentro'
import { PlanSemanal } from './PlanSemanal'
import type { Area, CentroCatalogo, DiaPlan, ModuloCentro, SocioCentro } from './tipos'
import { useCarga } from './useCarga'

type Parte = 'datos' | 'areas' | 'plan'

interface DetalleDatos {
  centro: CentroCatalogo | null
  modulos: ModuloCentro[]
  areas: Area[]
  plan: DiaPlan[]
  socios: SocioCentro[]
}

interface Props {
  cliente: SupabaseClient
  centroId: string
  /** Dirección de red: la única que cambia el socio del centro. */
  puedeSocio?: boolean
}

/** Detalle de un centro: sus datos, módulos (activar/desactivar), áreas y plan semanal. */
export function DetalleCentro({ cliente, centroId, puedeSocio }: Props) {
  const cargar = useCallback(async (): Promise<DetalleDatos> => {
    const [centro, modulos, areas, plan, socios] = await Promise.all([
      obtenerCentro(cliente, centroId),
      listarModulos(cliente, centroId),
      listarAreas(cliente, centroId),
      listarPlanSemanal(cliente, centroId),
      listarSocios(cliente),
    ])
    return { centro, modulos, areas, plan, socios }
  }, [cliente, centroId])
  const { datos, cargando, error, recargar, fijar } = useCarga(cargar)

  /** La parte de la pantalla que se está usando: su botón es el único amarillo. */
  const [enUso, setEnUso] = useState<Parte | null>(null)

  const volver = (
    <Link to={{ search: '' }} className={`${clasesBoton({ variante: 'enlace' })} self-start`}>
      <Icono nombre="atras" className="size-5" />
      Volver a los centros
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

  const { centro, modulos, areas, plan, socios } = datos
  const actualizar = (cambio: Partial<DetalleDatos>) => fijar((actual) => (actual ? { ...actual, ...cambio } : actual))
  // Con una función de cambio, dos guardados seguidos no se pisan.
  const cambiarModulos = (cambio: (actual: ModuloCentro[]) => ModuloCentro[]) =>
    fijar((actual) => (actual ? { ...actual, modulos: cambio(actual.modulos) } : actual))
  const cambiarAreas = (cambio: (actual: Area[]) => Area[]) =>
    fijar((actual) => (actual ? { ...actual, areas: cambio(actual.areas) } : actual))

  return (
    <div className="flex flex-col gap-8">
      <div className="-mt-3 flex flex-col">
        {volver}
        <h2 className="text-2xl lg:text-3xl">{nombreCentro(centro.nombre)}</h2>
        {centro.archivado_en || !centro.activo ? (
          <div className="mt-1">
            <InsigniaActivo activo={false} textoInactivo={centro.archivado_en ? 'Archivado' : 'Inactivo'} />
          </div>
        ) : null}
      </div>
      <div onFocusCapture={() => setEnUso('datos')}>
        <DatosCentroFormulario
          cliente={cliente}
          centro={centro}
          socios={socios}
          puedeSocio={puedeSocio}
          alGuardar={(nuevo) => actualizar({ centro: nuevo })}
          principal={enUso === 'datos'}
        />
      </div>
      <ModulosCentro cliente={cliente} centroId={centro.id} modulos={modulos} alCambiar={cambiarModulos} />
      <div onFocusCapture={() => setEnUso('areas')}>
        <AreasCentro cliente={cliente} centroId={centro.id} areas={areas} modulos={modulos} alCambiar={cambiarAreas} principal={enUso === 'areas'} />
      </div>
      <div onFocusCapture={() => setEnUso('plan')}>
        <PlanSemanal cliente={cliente} centroId={centro.id} plan={plan} alGuardar={(nuevo) => actualizar({ plan: nuevo })} principal={enUso === 'plan'} />
      </div>
    </div>
  )
}
