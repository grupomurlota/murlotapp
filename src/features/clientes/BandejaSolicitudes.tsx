import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, useSearchParams } from 'react-router'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { clasesBoton } from '../../components/estilosBoton'
import { estaTerminada, resumenProductos, type EstadoSolicitud } from '../../lib/dominio/solicitudes'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { Cotizar } from './Cotizar'
import { cargarSolicitudes, cuandoEs, permisosSolicitudes, type AvisoCambio, type SolicitudEquipo } from './datosSolicitudes'
import { FichaSolicitud } from './FichaSolicitud'

const GRUPOS: [EstadoSolicitud, string][] = [
  ['recibida', 'Por cotizar'],
  ['cotizada', 'Esperan al cliente'],
  ['confirmada', 'Por programar'],
  ['programada', 'Por entregar'],
]

/** `?parte=solicitudes` es la pestaña de Mando → Clientes; `solicitud`, la que está abierta. */
const LISTA = { search: '?parte=solicitudes' }

/**
 * Mando → Clientes → Solicitudes (RF-POR-07): las de todos los clientes, por lo que falta hacer. Los montos solo se
 * piden para Dirección y Administración.
 */
export function BandejaSolicitudes({ cliente }: { cliente: SupabaseClient }) {
  const { membresias } = useSesion()
  const [parametros] = useSearchParams()
  const cargar = useCallback(() => cargarSolicitudes(cliente), [cliente])
  const { datos, error, recargar } = useCarga(cargar)
  /** De qué solicitud es: al abrir otra, deja de verse. */
  const [aviso, setAviso] = useState<(AvisoCambio & { de: string }) | null>(null)
  const permisos = permisosSolicitudes(membresias)
  const id = parametros.get('solicitud')

  // Al abrir una o volver a la lista, el enlace que se tocó desaparece; al guardar, el botón: el foco pasa a lo nuevo.
  const vista = useRef<HTMLDivElement>(null)
  const anterior = useRef({ id, aviso })
  useEffect(() => {
    if (anterior.current.id === id && anterior.current.aviso === aviso) return
    anterior.current = { id, aviso }
    if (document.activeElement === document.body || aviso) vista.current?.focus()
  }, [id, aviso])

  if (!datos) return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando solicitudes…" />
  const abierta = datos.find((s) => s.id === id)
  const deEsta = aviso?.de === id ? aviso : null

  return (
    <div ref={vista} tabIndex={-1} className="flex scroll-mt-20 flex-col gap-6 focus:outline-none">
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {id && !abierta ? (
        <EstadoVacio
          nota="No encontramos esta solicitud"
          detalle="Puede que no tengas permiso para verla."
          accion={
            <Link to={LISTA} className={clasesBoton({ variante: 'enlace' })}>
              Ver las solicitudes
            </Link>
          }
        />
      ) : abierta ? (
        <Abierta key={abierta.id} solicitud={abierta} aviso={deEsta}>
          <FichaSolicitud
            cliente={cliente}
            solicitud={abierta}
            puedeAvanzar={permisos.avanzar}
            alTerminar={(nuevo) => {
              setAviso({ ...nuevo, de: abierta.id })
              recargar()
            }}
          >
            {permisos.verMontos ? (
              <Cotizar
                // Al cotizarse, retirarse o aceptarse se vuelve a leer.
                key={abierta.estado}
                cliente={cliente}
                solicitud={abierta}
                puedeCotizar={permisos.cotizar}
                alTerminar={(nuevo) => {
                  setAviso({ ...nuevo, de: abierta.id })
                  recargar()
                }}
              />
            ) : null}
          </FichaSolicitud>
        </Abierta>
      ) : (
        <Lista solicitudes={datos} />
      )}
    </div>
  )
}

function Abierta({ solicitud: s, aviso, children }: { solicitud: SolicitudEquipo; aviso: AvisoCambio | null; children: ReactNode }) {
  return (
    <>
      <div className="-mt-3 flex flex-col">
        <Link to={LISTA} className={`${clasesBoton({ variante: 'enlace' })} self-start`}>
          <Icono nombre="atras" className="size-5" />
          Volver a las solicitudes
        </Link>
        <h2 className="text-2xl wrap-anywhere lg:text-3xl">{s.cliente ?? 'Cliente'}</h2>
        <p className="text-base text-tinta-2">{`Solicitud ${s.folio}`}</p>
      </div>
      <AvisosGuardado error={aviso?.error ?? null} exito={aviso?.exito} />
      {children}
    </>
  )
}

function Lista({ solicitudes }: { solicitudes: SolicitudEquipo[] }) {
  if (solicitudes.length === 0) return <EstadoVacio vacia nota="Aún no hay solicitudes" detalle="Aquí verás lo que los clientes pidan en el portal." />
  const filas = (suyas: SolicitudEquipo[]) => (
    <ListaFilas>
      {suyas.map((s) => (
        <FilaLista
          key={s.id}
          a={{ search: `${LISTA.search}&solicitud=${encodeURIComponent(s.id)}` }}
          titulo={s.cliente ?? 'Cliente'}
          detalle={resumenProductos(s.lineas.map((l) => l.nombre))}
          masDetalle={`${cuandoEs(s)}, folio ${s.folio}`}
        />
      ))}
    </ListaFilas>
  )
  const terminadas = solicitudes.filter((s) => estaTerminada(s.estado)).reverse()
  const grupos = GRUPOS.map(([estado, titulo]) => ({ titulo, suyas: solicitudes.filter((s) => s.estado === estado) })).filter((g) => g.suyas.length > 0)
  return (
    <>
      {grupos.length === 0 ? <EstadoVacio nota="No hay solicitudes por atender" /> : null}
      {grupos.map((g) => (
        <Seccion key={g.titulo} titulo={`${g.titulo} (${g.suyas.length})`}>
          {filas(g.suyas)}
        </Seccion>
      ))}
      {terminadas.length > 0 ? <SeccionPlegada titulo={`Entregadas y canceladas (${terminadas.length})`}>{filas(terminadas)}</SeccionPlegada> : null}
    </>
  )
}
