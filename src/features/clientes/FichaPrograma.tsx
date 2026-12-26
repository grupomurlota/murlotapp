import { useCallback, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, type LinkProps } from 'react-router'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { clasesBoton } from '../../components/estilosBoton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { useCarga } from '../admin/useCarga'
import { AvancePrograma } from '../portal/AvancePrograma'
import { vigencia } from '../portal/programasPortal'
import { BeneficiariosPrograma } from './BeneficiariosPrograma'
import { CapacitacionesPrograma } from './CapacitacionesPrograma'
import type { Cliente } from './datosClientes'
import { cargarPrograma, permisosProgramas, type Edicion } from './datosProgramas'
import { DocumentosPrograma } from './DocumentosPrograma'
import { FormularioPrograma } from './FormularioPrograma'

interface Props {
  cliente: SupabaseClient
  id: string
  organizaciones: Cliente[]
  hayAviso: boolean
  /** La lista de programas. */
  volverA: LinkProps['to']
  /** Lo que se dice al llegar del alta. */
  exitoInicial: string | null
}

/** Un programa: su avance, sus beneficiarios, sus capacitaciones y sus documentos. */
export function FichaPrograma({ cliente, id, organizaciones, hayAviso, volverA, exitoInicial }: Props) {
  const { membresias } = useSesion()
  const cargar = useCallback(() => cargarPrograma(cliente, id), [cliente, id])
  const { datos, error, recargar } = useCarga(cargar)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [exito, setExito] = useState(exitoInicial)
  const disparador = useRef<HTMLElement | null>(null)

  const regresar = (
    <Link to={volverA} className={`${clasesBoton({ variante: 'enlace' })} self-start`}>
      <Icono nombre="atras" className="size-5" />
      Volver a los programas
    </Link>
  )
  if (!datos) {
    return (
      <>
        {regresar}
        {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando el programa…" />}
      </>
    )
  }
  const { programa, beneficiarios, capacitaciones, documentos, granjas } = datos
  if (!programa) return <EstadoVacio nota="No encontramos este programa" detalle="Puede que ya no exista o que no tengas permiso para verlo." accion={regresar} />

  const permisos = permisosProgramas(membresias)
  const abrir: Edicion['abrir'] = (clave) => (evento) => {
    disparador.current = evento.currentTarget
    setExito(null)
    setAbierto(clave)
  }
  const cerrar = () => setAbierto(null)
  const listo = (mensaje: string) => {
    setAbierto(null)
    setExito(mensaje)
    recargar()
  }
  const edicion: Edicion = { abierto, abrir, cerrar, listo, disparador }
  const comunes = { cliente, programaId: id, edicion }

  return (
    <>
      <div className="-mt-3 flex flex-col">
        {regresar}
        <h2 className="text-2xl wrap-anywhere lg:text-3xl">{programa.nombre}</h2>
        <p className="text-base wrap-anywhere text-tinta-2">{[organizaciones.find((o) => o.id === programa.organizacion_id)?.nombre, vigencia(programa)].filter(Boolean).join('. ')}</p>
        <div className="mt-1">
          <InsigniaActivo activo={programa.estado === 'activo'} textoInactivo="Cerrado" />
        </div>
      </div>
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      <AvisosGuardado error={null} exito={exito} />
      {abierto === 'programa' ? (
        <FormularioPrograma
          cliente={cliente}
          programa={programa}
          organizaciones={organizaciones}
          alGuardar={() => listo('Guardamos los cambios del programa.')}
          alCancelar={cerrar}
          disparador={disparador}
        />
      ) : null}
      {hayAviso && permisos.editar ? (
        <div hidden={abierto === 'programa'}>
          <Boton variante="secundario" disabled={abierto !== null} onClick={abrir('programa')}>
            Editar el programa
          </Boton>
        </div>
      ) : null}
      <AvancePrograma programa={programa} />
      <BeneficiariosPrograma {...comunes} beneficiarios={beneficiarios} granjas={granjas} organizaciones={organizaciones} puedeEditar={hayAviso && permisos.editar} />
      <CapacitacionesPrograma {...comunes} capacitaciones={capacitaciones} puedeEditar={hayAviso && permisos.capacitaciones} />
      <DocumentosPrograma {...comunes} documentos={documentos} puedeEditar={hayAviso && permisos.documentos} />
    </>
  )
}
