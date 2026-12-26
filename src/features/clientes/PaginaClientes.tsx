import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { clasesBoton } from '../../components/estilosBoton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { AperturaPortal } from './AperturaPortal'
import { BandejaIncidencias } from './BandejaIncidencias'
import { BandejaSolicitudes } from './BandejaSolicitudes'
import { BibliotecaMando } from './BibliotecaMando'
import { CatalogoProductos } from './CatalogoProductos'
import { cargarClientes, permisosClientes, type Cliente } from './datosClientes'
import { permisosPedidos } from './datosPedidos'
import { permisosSolicitudes } from './datosSolicitudes'
import { FichaCliente } from './FichaCliente'
import { ListaClientes } from './ListaClientes'
import { PedidosRecurrentes } from './PedidosRecurrentes'
import { ProgramasMando } from './ProgramasMando'
import { VacunasPortal } from './VacunasPortal'

type Permisos = ReturnType<typeof permisosClientes> & { solicitudes: boolean; pedidos: boolean }

interface Parte {
  id: string
  etiqueta: string
  ve: (permisos: Permisos) => boolean
}

/** Las partes de la sección, en el orden de las pestañas. La primera es la que se abre. */
const PARTES: readonly Parte[] = [
  { id: 'clientes', etiqueta: 'Clientes', ve: () => true },
  { id: 'biblioteca', etiqueta: 'Biblioteca', ve: () => true },
  { id: 'incidencias', etiqueta: 'Incidencias', ve: (p) => p.casos },
  { id: 'solicitudes', etiqueta: 'Solicitudes', ve: (p) => p.solicitudes },
  { id: 'pedidos', etiqueta: 'Pedidos', ve: (p) => p.pedidos },
  { id: 'programas', etiqueta: 'Programas', ve: () => true },
  { id: 'catalogo', etiqueta: 'Catálogo', ve: (p) => p.solicitudes },
  { id: 'apertura', etiqueta: 'Apertura del portal', ve: (p) => p.apertura || p.vacunas },
]

/**
 * Mando → Clientes: las organizaciones cliente con sus granjas, y lo que se atiende y se publica en su portal. Entran
 * todos los roles de red y cada uno ve solo sus partes; en la apertura, Dirección abre y cierra, y el MVZ solo decide
 * las próximas vacunas. La vista vive en la dirección (`?parte=apertura`, `?cliente=<id>`) para que el botón Atrás funcione.
 */
export function PaginaClientes() {
  const { cliente } = useSesion()
  if (!cliente) return <EstadoVacio nota="Falta configurar la conexión" detalle="Sin conexión con la base no se pueden ver los clientes." />
  return <Contenido cliente={cliente} />
}

function Contenido({ cliente }: { cliente: SupabaseClient }) {
  const { membresias, centros } = useSesion()
  const [parametros, setParametros] = useSearchParams()
  const cargar = useCallback(() => cargarClientes(cliente), [cliente])
  const { datos, error, recargar, fijar } = useCarga(cargar)
  /** El que se acaba de dar de alta: su ficha lo dice al abrir. */
  const [recien, setRecien] = useState<string | null>(null)

  const permisos: Permisos = { ...permisosClientes(membresias), solicitudes: permisosSolicitudes(membresias).ver, pedidos: permisosPedidos(membresias).ver }
  const partes = PARTES.filter((p) => p.ve(permisos))
  const abierta = partes.find((p) => p.id === parametros.get('parte')) ?? partes[0]
  const clienteId = parametros.get('cliente')

  // Al abrir un cliente o volver a la lista, el enlace que se tocó desaparece: el foco pasa a lo nuevo.
  const vista = useRef<HTMLDivElement>(null)
  const anterior = useRef(clienteId)
  useEffect(() => {
    if (anterior.current === clienteId) return
    anterior.current = clienteId
    if (document.activeElement === document.body) vista.current?.focus({ preventScroll: true })
  }, [clienteId])

  if (!datos) return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando clientes…" />

  const poner = (nuevo: Cliente) =>
    fijar((d) => d && { ...d, clientes: [...d.clientes.filter((c) => c.id !== nuevo.id), nuevo].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')) })
  const organizacion = datos.clientes.find((c) => c.id === clienteId)
  const hayAviso = datos.aviso !== null

  return (
    <div ref={vista} tabIndex={-1} className="flex flex-col gap-6 focus:outline-none">
      {partes.length > 1 ? <Pestanas partes={partes} abierta={abierta} /> : null}
      {/* Si falló la lectura después de un cambio, lo que se ve es lo anterior. */}
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {abierta.id === 'apertura' ? (
        <>
          {permisos.apertura ? <AperturaPortal cliente={cliente} datos={datos} recargar={recargar} /> : null}
          {permisos.vacunas ? <VacunasPortal cliente={cliente} aprobadas={datos.vacunasAprobadas} recargar={recargar} /> : null}
        </>
      ) : abierta.id === 'biblioteca' ? (
        <BibliotecaMando cliente={cliente} />
      ) : abierta.id === 'incidencias' ? (
        <BandejaIncidencias cliente={cliente} organizaciones={datos.clientes} hayAviso={hayAviso} />
      ) : abierta.id === 'solicitudes' ? (
        <BandejaSolicitudes cliente={cliente} organizaciones={datos.clientes} hayAviso={hayAviso} />
      ) : abierta.id === 'pedidos' ? (
        <PedidosRecurrentes cliente={cliente} organizaciones={datos.clientes} hayAviso={hayAviso} />
      ) : abierta.id === 'programas' ? (
        <ProgramasMando cliente={cliente} organizaciones={datos.clientes} hayAviso={hayAviso} />
      ) : abierta.id === 'catalogo' ? (
        <CatalogoProductos cliente={cliente} />
      ) : (
        <>
          {hayAviso ? null : (
            <Aviso
              tipo="info"
              titulo="Falta publicar el aviso de privacidad"
              accion={
                permisos.apertura ? (
                  <Link to={{ search: '?parte=apertura' }} className={clasesBoton({ variante: 'enlace' })}>
                    Ir a la apertura del portal
                  </Link>
                ) : null
              }
            >
              {permisos.apertura
                ? 'Hasta que lo publiques no se pueden dar de alta clientes, granjas ni visitas.'
                : 'Hasta entonces no se pueden dar de alta clientes, granjas ni visitas. Lo publica Dirección, en Clientes, Apertura del portal.'}
            </Aviso>
          )}
          {clienteId && !organizacion ? (
            <EstadoVacio
              nota="No encontramos a este cliente"
              detalle="Puede que ya no exista o que no tengas permiso para verlo."
              accion={
                <Link to={{ search: '' }} className={clasesBoton({ variante: 'enlace' })}>
                  Ver los clientes
                </Link>
              }
            />
          ) : organizacion ? (
            <FichaCliente
              key={organizacion.id}
              cliente={cliente}
              organizacion={organizacion}
              portalAbierto={datos.portalAbierto && datos.aperturas.some((a) => a.organizacion_id === organizacion.id && a.abierto)}
              centros={centros}
              puedeEditar={hayAviso && permisos.editar}
              puedeSeguimientos={hayAviso && permisos.seguimientos}
              exitoInicial={recien === organizacion.id ? 'Dimos de alta al cliente.' : null}
              alCambiar={poner}
            />
          ) : (
            <ListaClientes
              cliente={cliente}
              datos={datos}
              puedeAgregar={hayAviso && permisos.editar}
              alCrear={(nuevo) => {
                poner(nuevo)
                setRecien(nuevo.id)
                setParametros({ cliente: nuevo.id })
              }}
            />
          )}
        </>
      )}
    </div>
  )
}

/** Un solo renglón que se desliza de lado cuando no cabe. La abierta se lleva a la vista al cargar y al cambiar. */
function Pestanas({ partes, abierta }: { partes: readonly Parte[]; abierta: Parte }) {
  const lista = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const suya = lista.current?.querySelector<HTMLElement>('[aria-current="page"]')
    // Al centro, para que se vea que hay más a los lados. Solo mueve el renglón, no la página.
    if (lista.current && suya) lista.current.scrollLeft = suya.offsetLeft - (lista.current.clientWidth - suya.offsetWidth) / 2
  }, [abierta.id])
  return (
    <nav aria-label="Partes de Clientes" className="border-b-2 border-noche">
      {/* `relative`: `offsetLeft` se mide desde aquí. */}
      <ul ref={lista} role="list" className="relative flex gap-x-5 overflow-x-auto sm:gap-x-8">
        {partes.map((p, i) => (
          <li key={p.id} className="shrink-0">
            <Link
              to={{ search: i === 0 ? '' : `?parte=${p.id}` }}
              aria-current={abierta === p ? 'page' : undefined}
              className={`inline-flex min-h-12 min-w-12 items-center justify-center border-y-4 border-t-transparent text-base whitespace-nowrap no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta ${
                abierta === p ? 'border-b-noche font-bold text-noche' : 'border-b-transparent font-semibold text-tinta-2 hover:text-noche'
              }`}
            >
              {p.etiqueta}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
