import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Insignia } from '../../components/Insignia'
import { MensajeCampo } from '../../components/MensajeCampo'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { NOMBRE_CATEGORIA_CASO } from '../../lib/dominio/casos'
import { POR_MEDIO } from '../../lib/dominio/medios'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { usePantalla } from '../../lib/usePantalla'
import { useCarga } from '../admin/useCarga'
import { Conversacion } from '../casos/Conversacion'
import { mensajeErrorCaso, subirFotos } from '../casos/enviar'
import { FormularioMensaje, type MensajeNuevo } from '../casos/FormularioMensaje'
import { InsigniaEstadoCaso } from '../casos/InsigniaEstadoCaso'
import { useAlVolver } from '../casos/useAlVolver'
import { cuandoFue } from '../centros/formatoHora'
import { useContactoPortal, useRevisarPortal } from './contextoPortal'
import { EnlaceTelefono } from './EnlaceTelefono'
import { ESTADO_PARA_CLIENTE, type DetalleCasoPortal } from './incidenciasPortal'
import { marcarVisto } from './vistos'

/** `state` con el que llega quien acaba de reportar. */
export interface RecienAbierto {
  recien: true
  /** Llegó el primer envío, sin lo que cambió después. */
  sinCambios?: true
}

/** Un caso del cliente: en qué va, la conversación, contestar y, ya resuelto, calificar y cerrar. */
export function DetalleIncidencia() {
  const { id = '' } = useParams()
  return <Detalle key={id} id={id} />
}

function Detalle({ id }: { id: string }) {
  const { cliente, sesion } = useSesion()
  const revisar = useRevisarPortal()
  const contacto = useContactoPortal()
  const enLinea = useEnLinea()
  const { state } = useLocation()
  const { recien, sinCambios } = (state ?? {}) as Partial<RecienAbierto>
  const uid = sesion?.user.id ?? ''
  const cargar = useCallback(async (): Promise<{ caso: DetalleCasoPortal | null }> => {
    if (!enLinea) throw new Error('Sin señal.')
    const { data, error } = await cliente!.rpc('portal_incidencia', { p_id: id })
    // No existe, es de otra organización o el portal se cerró. 22P02: lo que trae la dirección no es un identificador.
    if (error?.code === '42501' || error?.code === '22P02') {
      void revisar()
      return { caso: null }
    }
    if (error) throw error
    return { caso: data as DetalleCasoPortal | null }
  }, [cliente, id, revisar, enLinea])
  const { datos, error, recargar } = useCarga(cargar)
  useAlVolver(recargar)
  const caso = datos?.caso ?? null
  usePantalla({ titulo: caso ? `Caso ${caso.folio}` : undefined })

  useEffect(() => {
    if (caso) marcarVisto(uid, caso)
  }, [uid, caso])

  if (!datos) {
    if (!error) return <Cargando />
    return (
      <Aviso
        tipo="error"
        icono={enLinea ? undefined : 'sinSenal'}
        accion={
          enLinea ? (
            <Boton variante="enlace" onClick={recargar}>
              Intentar otra vez
            </Boton>
          ) : undefined
        }
      >
        {enLinea ? 'No pudimos traer su caso.' : 'Su caso aparece cuando vuelva la señal.'}
      </Aviso>
    )
  }
  if (!caso) {
    return (
      <EstadoVacio
        nota="No encontramos este caso"
        detalle="Puede ser de otra organización."
        accion={
          <EnlaceBoton to="/portal/incidencias" replace tamano="captura">
            Ver mis casos
          </EnlaceBoton>
        }
      />
    )
  }
  return (
    <div className="flex flex-col gap-6">
      {sinCambios ? (
        <Aviso tipo="atencion" tamano="captura" titulo="Su primer envío sí llegó, sin sus últimos cambios">
          Su folio es {caso.folio}. Escriba abajo, como mensaje, lo que haya cambiado.
        </Aviso>
      ) : recien ? (
        <Aviso tipo="exito" tamano="captura" titulo="Recibimos su reporte">
          Su folio es {caso.folio}. Le respondemos en horario de oficina.
        </Aviso>
      ) : null}
      <div className="flex flex-col gap-1">
        <h2 className="text-[min(1.5rem,9.5vw)] leading-tight">{NOMBRE_CATEGORIA_CASO[caso.categoria]}</h2>
        {caso.granja ? <p className="text-lg leading-snug wrap-anywhere">{caso.granja}</p> : null}
        <p className="text-base text-tinta-2">
          {caso.medio ? `Lo registramos a su petición, ${POR_MEDIO[caso.medio]}, ${cuandoFue(caso.abierta_en)}` : `Reportado ${cuandoFue(caso.abierta_en)}`}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <InsigniaEstadoCaso estado={caso.estado} texto={ESTADO_PARA_CLIENTE[caso.estado]} />
          {caso.urgencia === 'urgente' && caso.estado !== 'cerrada' ? <Insignia estado="alerta" texto="Urgente" /> : null}
        </div>
      </div>
      {/* Ya resuelto no hace falta llamar. */}
      {caso.urgencia === 'urgente' && caso.estado !== 'resuelta' && caso.estado !== 'cerrada' ? (
        <div className="text-lg leading-snug">
          <p className="font-bold">Como es urgente, llame también {contacto ? 'por teléfono' : 'a su contacto en Grupo Murlota'}.</p>
          {contacto ? <EnlaceTelefono contacto={contacto} /> : null}
        </div>
      ) : null}
      <Seccion titulo="Conversación">
        <Conversacion mensajes={caso.mensajes} quien={(m) => (caso.medio && m === caso.mensajes[0] ? 'Lo que nos contó' : m.del_cliente ? 'Su mensaje' : 'Equipo Murlota')} />
      </Seccion>
      {error && enLinea ? (
        <Aviso
          tipo="atencion"
          accion={
            <Boton variante="enlace" onClick={recargar}>
              Actualizar
            </Boton>
          }
        >
          No pudimos actualizar el caso. Puede faltar lo más reciente.
        </Aviso>
      ) : null}
      <Acciones caso={caso} recargar={recargar} />
    </div>
  )
}

function Acciones({ caso, recargar }: { caso: DetalleCasoPortal; recargar: () => void }) {
  const { cliente } = useSesion()
  /** Contesta en lugar de cerrar: dijo que el problema sigue, o lo marcaron resuelto mientras escribía. */
  const [sigue, setSigue] = useState(caso.estado !== 'resuelta')
  const cerrado = useRef<HTMLDivElement>(null)
  const [recienCerrado, setRecienCerrado] = useState(false)
  useEffect(() => {
    if (recienCerrado && caso.estado === 'cerrada') cerrado.current?.focus()
  }, [recienCerrado, caso.estado])

  if (caso.estado === 'cerrada') {
    return (
      <div ref={cerrado} tabIndex={-1} className="flex flex-col gap-1 text-lg leading-snug focus:outline-none">
        <p className="font-bold">{recienCerrado ? 'Gracias. Este caso quedó cerrado.' : 'Este caso está cerrado.'}</p>
        {caso.calificacion ? <p>Su calificación: {caso.calificacion} de 5.</p> : null}
        <p className="text-tinta-2">Si vuelve a pasar, reporte un caso nuevo.</p>
      </div>
    )
  }
  if (caso.estado === 'resuelta' && !sigue) {
    return (
      <CerrarCaso
        caso={caso}
        alCerrar={() => {
          setRecienCerrado(true)
          recargar()
        }}
        alSeguir={() => setSigue(true)}
      />
    )
  }

  const enviar = async ({ id, texto, fotos }: MensajeNuevo) => {
    const rutas = await subirFotos(cliente!, caso.organizacion_id, caso.id, fotos)
    const { error } = await cliente!.rpc('portal_responder_incidencia', { p: { id, incidencia_id: caso.id, texto, fotos: rutas } })
    if (error) throw error
    recargar()
  }
  const llego = async (id: string) => {
    const { data, error } = await cliente!.rpc('portal_incidencia', { p_id: caso.id })
    if (error) throw error
    const esta = (data as DetalleCasoPortal).mensajes.find((m) => m.id === id)
    if (esta) recargar()
    return esta ?? null
  }
  return (
    <Seccion titulo="Contestar">
      <FormularioMensaje usted etiqueta="Su mensaje" textoEnviar="Enviar mensaje" exito="Enviamos su mensaje. Le respondemos en horario de oficina." enviar={enviar} llego={llego} />
      {caso.estado === 'resuelta' ? (
        <Boton variante="secundario" tamano="captura" ancho onClick={() => setSigue(false)}>
          Ya quedó, cerrar el caso
        </Boton>
      ) : null}
    </Seccion>
  )
}

const CALIFICACIONES = ['1', '2', '3', '4', '5'].map((n) => ({ valor: n, etiqueta: n }))

function CerrarCaso({ caso, alCerrar, alSeguir }: { caso: DetalleCasoPortal; alCerrar: () => void; alSeguir: () => void }) {
  const { cliente } = useSesion()
  const [calificacion, setCalificacion] = useState('')
  const [cerrando, setCerrando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function cerrar() {
    setCerrando(true)
    setError(null)
    try {
      const { error: fallo } = await cliente!.rpc('portal_cerrar_incidencia', { p_id: caso.id, p_calificacion: calificacion ? Number(calificacion) : null })
      if (fallo) throw fallo
      alCerrar()
    } catch (fallo) {
      setError(mensajeErrorCaso(fallo, true))
      setCerrando(false)
    }
  }

  return (
    <Seccion titulo="¿Quedó resuelto?">
      <p className="text-lg leading-snug">Si ya quedó, cierre el caso; después ya no podrá contestar en él. Si no, contéstenos y lo seguimos viendo.</p>
      <Selector etiqueta="¿Cómo le atendimos? 1 es mal y 5 es muy bien (opcional)" etiquetaVisible opciones={CALIFICACIONES} valor={calificacion} onCambio={setCalificacion} />
      <MensajeCampo id="error-cerrar" tipo="error" mensajes={error ? [error] : []} />
      <Boton tamano="captura" ancho ocupado={cerrando} textoOcupado="Cerrando…" onClick={() => void cerrar()}>
        Sí, cerrar el caso
      </Boton>
      <Boton variante="secundario" tamano="captura" ancho disabled={cerrando} onClick={alSeguir}>
        No, sigue el problema
      </Boton>
    </Seccion>
  )
}
