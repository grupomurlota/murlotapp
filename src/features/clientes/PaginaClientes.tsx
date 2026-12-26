import { useCallback, useEffect, useRef, useState } from 'react'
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
import { cargarClientes, permisosClientes, type Cliente } from './datosClientes'
import { FichaCliente } from './FichaCliente'
import { ListaClientes } from './ListaClientes'

type Permisos = ReturnType<typeof permisosClientes>

/** Las partes de la sección, en el orden de las pestañas. La primera es la que se abre. */
const PARTES: readonly { id: string; etiqueta: string; ve: (permisos: Permisos) => boolean }[] = [
  { id: 'clientes', etiqueta: 'Clientes', ve: () => true },
  { id: 'apertura', etiqueta: 'Apertura del portal', ve: (p) => p.apertura },
]

/**
 * Mando → Clientes: las organizaciones cliente con sus granjas, y la apertura del portal (solo Dirección).
 * La vista vive en la dirección (`?parte=apertura`, `?cliente=<id>`) para que el botón Atrás funcione.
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

  const permisos = permisosClientes(membresias)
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
      {partes.length > 1 ? (
        <nav aria-label="Partes de Clientes" className="border-b-2 border-noche">
          <ul role="list" className="flex flex-wrap gap-x-5 sm:gap-x-8">
            {partes.map((p, i) => (
              <li key={p.id}>
                <Link
                  to={{ search: i === 0 ? '' : `?parte=${p.id}` }}
                  aria-current={abierta === p ? 'page' : undefined}
                  className={`inline-flex min-h-12 min-w-12 items-center justify-center border-y-4 border-t-transparent text-base no-underline focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta ${
                    abierta === p ? 'border-b-noche font-bold text-noche' : 'border-b-transparent font-semibold text-tinta-2 hover:text-noche'
                  }`}
                >
                  {p.etiqueta}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {/* Si falló la lectura después de un cambio, lo que se ve es lo anterior. */}
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {abierta.id === 'apertura' ? (
        <AperturaPortal cliente={cliente} datos={datos} recargar={recargar} />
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
