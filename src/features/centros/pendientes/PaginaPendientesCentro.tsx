import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Aviso } from '../../../components/Aviso'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { Cargando } from '../../../components/Cargando'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { ListaFilas } from '../../../components/FilaLista'
import { Icono } from '../../../components/Icono'
import { SeccionPlegada } from '../../../components/SeccionPlegada'
import { Selector } from '../../../components/Selector'
import { plural } from '../../../components/trenteraConteo'
import { estaCerrada, ordenarIncidencias, type CategoriaIncidencia } from '../../../lib/dominio/incidencias'
import { titular } from '../../../lib/dominio/textosIncidencias'
import { DIAS_CERRADOS, usePendientesCentro } from '../../../lib/offline/pendientesCentro'
import { useEnLinea } from '../../../lib/offline/useEnLinea'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../../lib/supabase/tipos'
import { ROLES_CREAN_PENDIENTES } from '../permisosCentros'
import { useCatalogoActivo } from '../useCatalogoActivo'
import { FilaPendiente } from './FilaPendiente'

/** `state` con el que el formulario regresa a la lista. */
export interface RecienGuardado {
  guardado: {
    id: string
    texto: string
    /** `?tipo=…` con el que se abrió el formulario, para agregar otro igual. */
    otro: string
  }
}

type Filtro = 'todos' | 'abasto' | 'envio'
const FILTROS: { valor: Filtro; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'abasto', etiqueta: 'Hay que traer' },
  { valor: 'envio', etiqueta: 'Hay que enviar' },
]

/**
 * Pendientes del centro (RF-CEN-16, RF-CEN-17): lo que falta, lo que hay que enviar y lo que hay que arreglar, lo
 * urgente primero. Sirve sin señal. No confundir con «Por enviar», que es lo que espera señal.
 */
export function PaginaPendientesCentro() {
  const { centro, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  const enLinea = useEnLinea()
  const hoy = fechaHoyMexico()
  const { incidencias, sinEnviar, descargado, cargando, error, reintentar } = usePendientesCentro(centro?.id ?? null, hoy)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  if (aviso || !centro) return <>{aviso}</>

  const agrega = tieneAlgunRol(roles, ROLES_CREAN_PENDIENTES)
  const abiertos = ordenarIncidencias(incidencias, hoy)
  const deTipo = (c: CategoriaIncidencia) => abiertos.filter((i) => i.categoria === c)
  const visibles = filtro === 'todos' ? abiertos : deTipo(filtro)
  const cerrados = incidencias
    .filter((i) => estaCerrada(i.estado) && (filtro === 'todos' || i.categoria === filtro))
    .sort((a, b) => (b.cerrada_el ?? '').localeCompare(a.cerrada_el ?? '') || a.texto.localeCompare(b.texto, 'es-MX'))
  const cuentas: Record<Filtro, number> = { todos: abiertos.length, abasto: deTipo('abasto').length, envio: deTipo('envio').length }
  const nuncaBajo = !descargado && !enLinea

  return (
    <div className="flex flex-col gap-5">
      <Guardado sinEnviar={sinEnviar} />
      {agrega ? (
        <EnlaceBoton to="/centros/pendientes-centro/nuevo" tamano="captura" ancho>
          <Icono nombre="sumar" className="size-6" />
          Agregar pendiente
        </EnlaceBoton>
      ) : null}
      {error ? (
        <Aviso
          tipo="atencion"
          tamano="captura"
          titulo="No pudimos actualizar los pendientes"
          accion={
            <Boton variante="enlace" onClick={reintentar}>
              Reintentar
            </Boton>
          }
        >
          Ves lo que hay guardado en tu celular.
        </Aviso>
      ) : null}
      {abiertos.length > 0 ? (
        <Selector etiqueta="Pendientes que se ven" opciones={FILTROS.map((f) => ({ ...f, cuenta: cuentas[f.valor] }))} valor={filtro} onCambio={setFiltro} />
      ) : null}

      {visibles.length > 0 ? (
        <ListaFilas fuerte aria-label="Pendientes abiertos">
          {visibles.map((p) => (
            <FilaPendiente key={p.id} pendiente={p} hoy={hoy} sinEnviar={sinEnviar.has(p.id)} />
          ))}
        </ListaFilas>
      ) : cargando ? (
        <Cargando texto="Descargando los pendientes…" />
      ) : abiertos.length > 0 ? (
        <p className="text-lg leading-snug">{filtro === 'abasto' ? 'No hay nada que traer.' : 'No hay nada que enviar.'}</p>
      ) : nuncaBajo || (error && !descargado) ? null : (
        <EstadoVacio vacia nota="Nada pendiente" detalle="Aquí se anota lo que falta, lo que hay que enviar y lo que hay que arreglar en tu centro." />
      )}
      {nuncaBajo ? <p className="text-lg leading-snug text-tinta-2">Con señal verás los demás pendientes de tu centro.</p> : null}

      {cerrados.length > 0 ? (
        <SeccionPlegada titulo="Cerrados" detalle={`${plural(cerrados.length, 'pendiente', 'pendientes')} en los últimos ${DIAS_CERRADOS} días`}>
          <ListaFilas>
            {cerrados.map((p) => (
              <FilaPendiente key={p.id} pendiente={p} hoy={hoy} sinEnviar={sinEnviar.has(p.id)} />
            ))}
          </ListaFilas>
        </SeccionPlegada>
      ) : null}
    </div>
  )
}

/** Confirmación al volver del formulario, con «Agregar otro». */
function Guardado({ sinEnviar }: { sinEnviar: Set<string> }) {
  const { state, pathname } = useLocation()
  const navegar = useNavigate()
  const caja = useRef<HTMLDivElement>(null)
  const guardado = (state as Partial<RecienGuardado> | null)?.guardado
  const id = guardado?.id
  useEffect(() => {
    if (!id) return
    caja.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [id])
  if (!guardado) return null
  return (
    <div ref={caja} tabIndex={-1} className="focus:outline-none">
      <Aviso
        tipo="exito"
        tamano="captura"
        titulo="Pendiente guardado"
        onCerrar={() => void navegar(pathname, { replace: true })}
        accion={
          // `replace`: al guardar varios seguidos, «atrás» no pasa por cada confirmación.
          <EnlaceBoton to={`/centros/pendientes-centro/nuevo${guardado.otro}`} replace variante="enlace" tamano="captura">
            Agregar otro
          </EnlaceBoton>
        }
      >
        <p>«{titular(guardado.texto)}»</p>
        {sinEnviar.has(guardado.id) ? <p>Está en tu celular y se envía solo cuando hay señal.</p> : null}
      </Aviso>
    </div>
  )
}
