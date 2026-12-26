import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link, useSearchParams } from 'react-router'
import { Boton } from '../../components/Boton'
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
import type { Cliente } from './datosClientes'
import { cargarSolicitudes, cotizacionesPorRenovar, cuandoEs, permisosSolicitudes, type AvisoCambio, type PorRenovar, type SolicitudEquipo } from './datosSolicitudes'
import { FichaSolicitud } from './FichaSolicitud'
import { InsigniaPorRenovar } from './InsigniaPorRenovar'
import { RegistrarSolicitud } from './RegistrarSolicitud'
import { avisoDeRegistro } from './useRegistro'

const GRUPOS: [EstadoSolicitud, string][] = [
  ['recibida', 'Por cotizar'],
  ['cotizada', 'Esperan al cliente'],
  ['confirmada', 'Por programar'],
  ['programada', 'Por entregar'],
]

/** `?parte=solicitudes` es la pestaña de Mando → Clientes; `solicitud`, la que está abierta. */
const LISTA = { search: '?parte=solicitudes' }
const deSolicitud = (id: string) => `${LISTA.search}&solicitud=${encodeURIComponent(id)}`

interface Props {
  cliente: SupabaseClient
  organizaciones: readonly Cliente[]
  /** Ya se publicó el aviso de privacidad: sin él, la base no registra solicitudes. */
  hayAviso: boolean
}

/**
 * Mando → Clientes → Solicitudes (RF-POR-07): las de todos los clientes, por lo que falta hacer, y registrar una a
 * petición de un cliente (RF-POR-06). Los montos solo se piden para Dirección y Administración.
 */
export function BandejaSolicitudes({ cliente, organizaciones, hayAviso }: Props) {
  const { membresias } = useSesion()
  const [parametros, setParametros] = useSearchParams()
  const cargar = useCallback(async () => {
    const [solicitudes, porRenovar] = await Promise.all([
      cargarSolicitudes(cliente),
      // Es solo una marca: si falla, la lista se ve sin ella.
      cotizacionesPorRenovar(cliente).catch(() => new Map<string, PorRenovar>()),
    ])
    return { solicitudes, porRenovar }
  }, [cliente])
  const { datos, cargando, error, recargar } = useCarga(cargar)
  const [registrando, setRegistrando] = useState(false)
  const disparador = useRef<HTMLButtonElement>(null)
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
  const abierta = datos.solicitudes.find((s) => s.id === id)
  const deEsta = aviso?.de === id ? aviso : null

  return (
    <div ref={vista} tabIndex={-1} className="flex scroll-mt-20 flex-col gap-6 focus:outline-none">
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {id && !abierta && deEsta && (cargando || error) ? (
        <>
          <AvisosGuardado error={deEsta.error ?? null} exito={deEsta.exito} />
          {cargando ? <Cargando texto="Cargando la solicitud…" /> : null}
        </>
      ) : id && !abierta ? (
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
            porRenovar={datos.porRenovar.get(abierta.id)}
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
      ) : registrando ? (
        <RegistrarSolicitud
          cliente={cliente}
          clientes={organizaciones.filter((o) => o.activa)}
          alRegistrar={(nueva) => {
            setRegistrando(false)
            setAviso({ ...avisoDeRegistro(nueva, `Registramos la solicitud ${nueva.folio}. Falta que Administración mande la cotización.`), de: nueva.id })
            recargar()
            setParametros(deSolicitud(nueva.id))
          }}
          alCancelar={() => setRegistrando(false)}
          disparador={disparador}
        />
      ) : (
        <>
          {!permisos.registrar ? null : hayAviso ? (
            <Boton ref={disparador} className="self-start" onClick={() => setRegistrando(true)}>
              <Icono nombre="sumar" className="size-5" />
              Registrar una solicitud
            </Boton>
          ) : (
            <p className="text-base text-tinta-2">Para registrar solicitudes, falta que Dirección publique el aviso de privacidad.</p>
          )}
          <Lista solicitudes={datos.solicitudes} porRenovar={datos.porRenovar} />
        </>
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

function Lista({ solicitudes, porRenovar }: { solicitudes: SolicitudEquipo[]; porRenovar: Map<string, PorRenovar> }) {
  if (solicitudes.length === 0) return <EstadoVacio vacia nota="Aún no hay solicitudes" detalle="Aquí verás lo que los clientes pidan en el portal." />
  const filas = (suyas: SolicitudEquipo[]) => (
    <ListaFilas>
      {suyas.map((s) => {
        const renovar = porRenovar.get(s.id)
        return (
          <FilaLista
            key={s.id}
            a={{ search: deSolicitud(s.id) }}
            titulo={s.cliente ?? 'Cliente'}
            detalle={resumenProductos(s.lineas.map((l) => l.nombre))}
            masDetalle={
              <>
                <span className="block">{`${cuandoEs(s)}, folio ${s.folio}`}</span>
                {renovar ? <InsigniaPorRenovar estado={renovar} /> : null}
              </>
            }
          />
        )
      })}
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
