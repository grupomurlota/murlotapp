import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { NOMBRE_ESTADO_SOLICITUD, estaTerminada, resumenProductos } from '../../lib/dominio/solicitudes'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import { cargarSolicitudes, cuandoEs, permisosSolicitudes, type AvisoCambio, type SolicitudEquipo } from './datosSolicitudes'
import { FichaSolicitud } from './FichaSolicitud'

/**
 * Centros → Más → Clientes: las solicitudes de las granjas que atiende el centro, sin montos. El responsable las ve;
 * logística las programa y las entrega.
 * SUPUESTO: se consulta con señal y no se guarda en el celular, porque trae datos de clientes.
 */
export function SolicitudesCentro() {
  const { cliente, membresias, centroActivo } = useSesion()
  if (!cliente || !centroActivo) return null
  const permisos = permisosSolicitudes(membresias, centroActivo.id)
  if (!permisos.ver) return null
  return <Contenido key={centroActivo.id} cliente={cliente} centroId={centroActivo.id} puedeAvanzar={permisos.avanzar} />
}

function Contenido({ cliente, centroId, puedeAvanzar }: { cliente: SupabaseClient; centroId: string; puedeAvanzar: boolean }) {
  // Al volver la señal se pide otra vez.
  const enLinea = useEnLinea()
  const cargar = useCallback(async () => {
    if (!enLinea) throw new Error('Sin señal.')
    return cargarSolicitudes(cliente, centroId)
  }, [cliente, centroId, enLinea])
  const { datos, error, recargar } = useCarga(cargar)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [aviso, setAviso] = useState<AvisoCambio>({})
  // Al terminar, el botón que se tocó ya no está: el foco sube a donde dice qué pasó.
  const arriba = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (aviso.exito || aviso.error) arriba.current?.focus()
  }, [aviso])

  const fila = (s: SolicitudEquipo) => (
    <FilaLista
      key={s.id}
      titulo={s.granja}
      detalle={resumenProductos(s.lineas.map((l) => l.nombre))}
      masDetalle={estaTerminada(s.estado) ? NOMBRE_ESTADO_SOLICITUD[s.estado] : `${NOMBRE_ESTADO_SOLICITUD[s.estado]}. ${cuandoEs(s)}`}
      abierta={abierta === s.id}
      alTocar={() => {
        setAviso({})
        setAbierta(abierta === s.id ? null : s.id)
      }}
    >
      {/* Una a la vez: un solo botón amarillo. */}
      {abierta === s.id ? (
        <FichaSolicitud
          cliente={cliente}
          solicitud={s}
          puedeAvanzar={puedeAvanzar}
          alTerminar={(nuevo) => {
            setAviso(nuevo)
            recargar()
          }}
        />
      ) : null}
    </FilaLista>
  )
  const abiertas = datos?.filter((s) => !estaTerminada(s.estado)) ?? []
  const terminadas = datos?.filter((s) => estaTerminada(s.estado)).reverse() ?? []

  return (
    <div className="flex flex-col gap-6">
      <Seccion titulo="Solicitudes">
        <div ref={arriba} tabIndex={-1} className="scroll-mt-20 focus:outline-none">
          <AvisosGuardado error={aviso.error ?? null} exito={aviso.exito} />
        </div>
        {!enLinea ? (
          <Aviso tipo="info" icono="sinSenal">
            {datos ? 'Sin señal: puede faltar lo más reciente.' : 'Las solicitudes aparecen cuando vuelva la señal.'}
          </Aviso>
        ) : error ? (
          <ErrorCarga mensaje={error} alReintentar={recargar} />
        ) : !datos ? (
          <Cargando texto="Cargando solicitudes…" />
        ) : null}
        {datos && abiertas.length === 0 ? (
          <EstadoVacio nota="No hay solicitudes por atender" detalle="Aquí verás lo que pidan las granjas que atiende tu centro." />
        ) : null}
        {abiertas.length > 0 ? <ListaFilas>{abiertas.map(fila)}</ListaFilas> : null}
      </Seccion>
      {terminadas.length > 0 ? (
        <SeccionPlegada titulo={`Entregadas y canceladas (${terminadas.length})`}>
          <ListaFilas>{terminadas.map(fila)}</ListaFilas>
        </SeccionPlegada>
      ) : null}
    </div>
  )
}
