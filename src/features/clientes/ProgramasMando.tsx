import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSearchParams } from 'react-router'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { numero } from '../centros/operacion/formato'
import { Dato, GranjasConAves } from '../portal/AvancePrograma'
import { vigencia } from '../portal/programasPortal'
import type { Cliente } from './datosClientes'
import { cargarProgramas, permisosProgramas, type ProgramaEquipo } from './datosProgramas'
import { FichaPrograma } from './FichaPrograma'
import { FormularioPrograma } from './FormularioPrograma'

interface Props {
  cliente: SupabaseClient
  organizaciones: Cliente[]
  /** Hay aviso de privacidad publicado: sin él, la base no deja escribir. */
  hayAviso: boolean
}

/** `?parte=programas` es la pestaña de Mando → Clientes; `programa`, el que está abierto. */
const PARTE = 'programas'

/** Mando → Clientes → Programas (RF-POR-11, RF-MAN-07): el seguimiento de la red, los programas y la ficha de cada uno. */
export function ProgramasMando({ cliente, organizaciones, hayAviso }: Props) {
  const [parametros, setParametros] = useSearchParams()
  /** El que se acaba de crear: su ficha lo dice al abrir. */
  const [recien, setRecien] = useState<string | null>(null)
  const id = parametros.get('programa')

  // Al abrir uno o volver a la lista, el enlace que se tocó desaparece: el foco pasa a lo nuevo.
  const vista = useRef<HTMLDivElement>(null)
  const anterior = useRef(id)
  useEffect(() => {
    if (anterior.current === id) return
    anterior.current = id
    if (document.activeElement === document.body) vista.current?.focus()
  }, [id])

  return (
    <div ref={vista} tabIndex={-1} className="flex scroll-mt-20 flex-col gap-6 focus:outline-none">
      {id ? (
        <FichaPrograma
          key={id}
          cliente={cliente}
          id={id}
          organizaciones={organizaciones}
          hayAviso={hayAviso}
          volverA={{ search: `?parte=${PARTE}` }}
          exitoInicial={recien === id ? 'Guardamos el programa. Ahora agrega a sus beneficiarios.' : null}
        />
      ) : (
        <Lista
          cliente={cliente}
          organizaciones={organizaciones}
          hayAviso={hayAviso}
          alCrear={(nuevo) => {
            setRecien(nuevo)
            setParametros({ parte: PARTE, programa: nuevo })
          }}
        />
      )}
    </div>
  )
}

function Lista({ cliente, organizaciones, hayAviso, alCrear }: Props & { alCrear: (id: string) => void }) {
  const { membresias } = useSesion()
  const cargar = useCallback(() => cargarProgramas(cliente), [cliente])
  const { datos, error, recargar } = useCarga(cargar)
  const [agregando, setAgregando] = useState(false)
  const disparador = useRef<HTMLButtonElement>(null)
  const { editar, capacitaciones, documentos } = permisosProgramas(membresias)

  if (!datos) return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando programas…" />
  const { programas, red } = datos
  const nombres = new Map(organizaciones.map((o) => [o.id, o.nombre]))
  const filas = (suyos: ProgramaEquipo[]) => (
    <ListaFilas>
      {suyos.map((p) => (
        <FilaLista
          key={p.id}
          a={{ search: `?parte=${PARTE}&programa=${encodeURIComponent(p.id)}` }}
          titulo={p.nombre}
          detalle={[nombres.get(p.organizacion_id), vigencia(p)].filter(Boolean).join('. ')}
          masDetalle={`Granjas entregadas: ${numero(p.avance.granjas_entregadas)}${p.metas.granjas ? ` de ${numero(p.metas.granjas)}` : ''}`}
        />
      ))}
    </ListaFilas>
  )
  const activos = programas.filter((p) => p.estado === 'activo')
  const cerrados = programas.filter((p) => p.estado === 'cerrado')

  return (
    <>
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {(editar || capacitaciones || documentos) && !hayAviso ? <p className="max-w-prose text-base">Falta publicar el aviso de privacidad. Hasta entonces no se pueden crear programas ni cambiarlos.</p> : null}
      {editar && hayAviso ? (
        <div hidden={agregando}>
          <Boton ref={disparador} onClick={() => setAgregando(true)}>
            <Icono nombre="sumar" className="size-5" />
            Nuevo programa
          </Boton>
        </div>
      ) : null}
      {agregando ? (
        <FormularioPrograma cliente={cliente} organizaciones={organizaciones} alGuardar={alCrear} alCancelar={() => setAgregando(false)} disparador={disparador} />
      ) : null}
      {programas.length === 0 ? (
        agregando ? null : <EstadoVacio vacia nota="Aún no hay programas" detalle="Los crean Comercial y el Administrador de la app, para un gobierno o una fundación." />
      ) : (
        <Seccion titulo="Programas activos">{activos.length > 0 ? filas(activos) : <p className="text-lg">No hay programas activos.</p>}</Seccion>
      )}
      {cerrados.length > 0 ? <SeccionPlegada titulo={`Programas cerrados (${cerrados.length})`}>{filas(cerrados)}</SeccionPlegada> : null}
      {red ? (
        <>
          <Seccion titulo="Seguimiento de la red" detalle="Todas las granjas de clientes, con programa o sin él">
            <dl>
              <Dato nombre="Granjas entregadas">{numero(red.granjas_entregadas)}</Dato>
              <Dato nombre="Granjas visitadas">{numero(red.granjas_visitadas)}</Dato>
              <Dato nombre="Visitas">{numero(red.visitas)}</Dato>
              <Dato nombre="Capacitaciones en granjas">{numero(red.capacitaciones)}</Dato>
            </dl>
          </Seccion>
          <GranjasConAves meses_6={red.meses_6} meses_12={red.meses_12} />
        </>
      ) : null}
    </>
  )
}
