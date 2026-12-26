import { useCallback, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { NOMBRE_CATEGORIA_CASO, NOMBRE_ESTADO_CASO, type EstadoCaso } from '../../lib/dominio/casos'
import { POR_MEDIO } from '../../lib/dominio/medios'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { CampoOpciones } from '../admin/Campos'
import { useCarga } from '../admin/useCarga'
import { claveBorrador } from '../casos/borradores'
import { Conversacion } from '../casos/Conversacion'
import { mensajeErrorCaso, subirFotos } from '../casos/enviar'
import { FormularioMensaje, type MensajeNuevo } from '../casos/FormularioMensaje'
import { InsigniaEstadoCaso } from '../casos/InsigniaEstadoCaso'
import { useAlVolver } from '../casos/useAlVolver'
import { cuandoFue } from '../centros/formatoHora'
import { atenderCaso, cargarCaso, duracion, guardarNota, pasoElObjetivo, quienAtiende, responderCaso, type Bandeja, type Caso, type MensajeEquipo } from './datosCasos'

interface Props {
  cliente: SupabaseClient
  caso: Caso
  bandeja: Bandeja
  /** De quién es: la organización en el Mando, la granja en Centros. */
  titulo: string
  /** En Centros, lo escrito se guarda en el celular hasta enviarlo. */
  conBorrador?: boolean
  /** Algo cambió en la base: la bandeja se lee otra vez. */
  alCambiar: () => void
}

/**
 * Un caso para el equipo (RF-MAN-05): la conversación con el cliente, contestar, en qué va, quién lo atiende y las
 * notas internas. Quien solo lo puede ver no tiene botones. Móntalo con `key={caso.id}`.
 */
export function CasoIncidencia({ cliente, caso, bandeja, titulo, conBorrador = false, alCambiar }: Props) {
  const { sesion } = useSesion()
  const enLinea = useEnLinea()
  const uid = sesion?.user.id ?? ''
  const granja = caso.granja_id ? bandeja.granjas.get(caso.granja_id) : undefined
  const centroId = granja?.centro_id ?? null
  const cargar = useCallback(() => {
    if (!enLinea) return Promise.reject(new Error('Sin señal.'))
    return cargarCaso(cliente, caso.id, caso.categoria, centroId)
  }, [cliente, caso.id, caso.categoria, centroId, enLinea])
  const { datos, error, recargar } = useCarga(cargar)
  useAlVolver(recargar)

  const cambio = () => {
    recargar()
    alCambiar()
  }
  const nombre = (persona: string | null) => (persona ? bandeja.personas.get(persona)?.nombre : undefined)

  /** Contestar un caso nuevo lo pasa a «En atención». Si esto falla, enviar otra vez no repite el mensaje. */
  const contestado = async () => {
    if (caso.estado === 'abierta') await atenderCaso(cliente, caso.id, { estado: 'en_atencion' })
    cambio()
  }
  const responder = async ({ id, texto, fotos }: MensajeNuevo) => {
    const rutas = await subirFotos(cliente, caso.organizacion_id, caso.id, fotos)
    await responderCaso(cliente, { id, incidencia_id: caso.id, texto, fotos: rutas })
    await contestado()
  }
  const llego = async (id: string) => {
    const { mensajes } = await cargarCaso(cliente, caso.id, caso.categoria, centroId)
    const esta = mensajes.find((m) => m.id === id)
    if (esta) await contestado()
    return esta ?? null
  }
  const anotar = async ({ id, texto }: MensajeNuevo) => {
    await guardarNota(cliente, { id, incidencia_id: caso.id, texto })
    recargar()
  }
  const notaGuardada = async (id: string) => {
    const { notas } = await cargarCaso(cliente, caso.id, caso.categoria, centroId)
    const esta = notas.find((n) => n.id === id)
    if (esta) recargar()
    return esta ?? null
  }

  const primero = datos?.mensajes[0]
  // El primer mensaje de un caso registrado lo escribió el equipo con lo que contó el cliente.
  const quien = (m: MensajeEquipo) =>
    caso.medio && m === primero ? `Cliente, ${POR_MEDIO[caso.medio]}` : [m.del_cliente ? 'Cliente' : 'Equipo Murlota', nombre(m.creado_por)].filter(Boolean).join(': ')

  const cerrado = caso.estado === 'cerrada'
  const horas = bandeja.objetivos.get(caso.categoria)
  const ficha: [string, string | null | undefined][] = [
    ['Granja', granja && granja.nombre !== titulo ? granja.nombre : null],
    ['Reportado', cuandoFue(caso.creado_en)],
    ['Llegó', caso.medio && `${POR_MEDIO[caso.medio]}, lo registró ${nombre(caso.creado_por) ?? 'otra persona del equipo'}`],
    ['Primera respuesta', caso.primera_respuesta_en ? `en ${duracion(caso.creado_en, caso.primera_respuesta_en)}` : `falta, lleva ${duracion(caso.creado_en)}`],
    ['Tiempo objetivo', horas ? (horas === 1 ? '1 hora' : `${horas} horas`) : null],
    ['Lo atiende', caso.asignada_a ? (nombre(caso.asignada_a) ?? 'Otra persona del equipo') : 'Nadie todavía'],
    ['Cerrado', caso.cerrada_en && cuandoFue(caso.cerrada_en)],
    ['Calificación', caso.calificacion ? `${caso.calificacion} de 5` : null],
  ]

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-[min(1.5rem,9.5vw)] leading-tight wrap-anywhere">{titulo}</h2>
        <p className="text-lg leading-snug">
          {NOMBRE_CATEGORIA_CASO[caso.categoria]}, caso <span className="whitespace-nowrap">{caso.folio}</span>
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <InsigniaEstadoCaso estado={caso.estado} texto={NOMBRE_ESTADO_CASO[caso.estado]} />
          {caso.urgencia === 'urgente' && !cerrado ? <Insignia estado="alerta" texto="Urgente" /> : null}
          {pasoElObjetivo(caso, bandeja.objetivos) ? <Insignia estado="alerta" icono="pendiente" texto="Pasó el tiempo objetivo" /> : null}
        </div>
        <dl className="flex flex-col gap-1 text-lg leading-snug">
          {ficha.map(([dato, valor]) =>
            valor ? (
              <div key={dato} className="flex flex-wrap gap-x-1.5">
                <dt className="text-tinta-2">{dato}:</dt>
                <dd className="font-bold wrap-anywhere">{valor}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </div>
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {!datos ? (
        error ? null : (
          <Cargando texto="Cargando el caso…" />
        )
      ) : (
        <>
          <Seccion titulo="Conversación">
            <Conversacion mensajes={datos.mensajes} quien={quien} />
          </Seccion>
          {cerrado ? null : datos.puedeAtender ? (
            <>
              <Seccion titulo="Contestar al cliente">
                <FormularioMensaje
                  etiqueta="Respuesta"
                  ayuda="El cliente la lee tal como la escribas. No pongas precios ni promesas de producción."
                  textoEnviar="Enviar respuesta"
                  exito="Respuesta enviada."
                  clave={conBorrador ? claveBorrador(uid, caso.id) : undefined}
                  enviar={responder}
                  llego={llego}
                />
              </Seccion>
              <Atencion
                caso={caso}
                opciones={[...bandeja.personas.values()]
                  .filter((p) => (p.activa && datos.atienden.has(p.id)) || p.id === caso.asignada_a)
                  .sort((a, b) => Number(b.id === uid) - Number(a.id === uid) || a.nombre.localeCompare(b.nombre, 'es-MX'))
                  .map((p) => ({ id: p.id, nombre: p.id === uid ? `${p.nombre} (tú)` : p.nombre }))}
                guardar={async (nuevo) => {
                  await atenderCaso(cliente, caso.id, nuevo)
                  cambio()
                }}
              />
            </>
          ) : (
            <Aviso tipo="info" tamano="captura">
              Tú solo lo puedes ver. Lo contesta {quienAtiende(caso.categoria, centroId)}.
            </Aviso>
          )}
          {datos.puedeAtender || datos.notas.length > 0 ? (
            <Seccion titulo="Notas internas" detalle="Solo las lee el equipo. El cliente no las ve.">
              {datos.notas.length > 0 ? (
                <ul role="list" className="flex flex-col gap-3 text-lg leading-snug">
                  {datos.notas.map((n) => (
                    <li key={n.id} className="border-l-4 border-linea pl-3 wrap-anywhere whitespace-pre-line">
                      <span className="block text-base text-tinta-2">{[nombre(n.creado_por), cuandoFue(n.creado_en)].filter(Boolean).join(', ')}</span>
                      {n.texto}
                    </li>
                  ))}
                </ul>
              ) : null}
              {datos.puedeAtender ? (
                <FormularioMensaje etiqueta="Nota nueva" textoEnviar="Guardar nota" exito="Nota guardada." conFotos={false} variante="secundario" enviar={anotar} llego={notaGuardada} />
              ) : null}
            </Seccion>
          ) : null}
        </>
      )}
    </div>
  )
}

const ESTADOS_QUE_SE_ELIGEN: readonly EstadoCaso[] = ['en_atencion', 'esperando_cliente', 'resuelta']

interface PropsAtencion {
  caso: Caso
  opciones: { id: string; nombre: string }[]
  guardar: (cambio: { estado?: EstadoCaso; asignada_a?: string | null }) => Promise<void>
}

/** En qué va y quién lo atiende. Solo se manda lo que se cambió. */
function Atencion({ caso, opciones, guardar }: PropsAtencion) {
  const [estado, setEstado] = useState<EstadoCaso | null>(null)
  const [asignada, setAsignada] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const actual = caso.asignada_a ?? ''
  const cambiaEstado = estado !== null && estado !== caso.estado
  const cambiaAsignada = asignada !== null && asignada !== actual
  useSinGuardar(cambiaEstado || cambiaAsignada)

  async function alGuardar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setExito(null)
    if (!cambiaEstado && !cambiaAsignada) {
      setExito('No hay cambios por guardar.')
      return
    }
    setGuardando(true)
    try {
      await guardar({ ...(cambiaEstado ? { estado } : {}), ...(cambiaAsignada ? { asignada_a: asignada || null } : {}) })
      setExito('Cambios guardados.')
    } catch (fallo) {
      setError(mensajeErrorCaso(fallo, false))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Seccion titulo="En qué va">
      <form noValidate onSubmit={(e) => void alGuardar(e)} className="flex flex-col gap-4">
        <CampoOpciones
          id="caso-estado"
          etiqueta="Estado"
          obligatorio
          tamano="captura"
          disabled={guardando}
          ayuda="Al marcarlo resuelto, el cliente puede calificar y cerrar."
          value={estado ?? caso.estado}
          onChange={(e) => {
            setEstado(e.target.value as EstadoCaso)
            setExito(null)
          }}
        >
          {[...(caso.estado === 'abierta' ? (['abierta'] as const) : []), ...ESTADOS_QUE_SE_ELIGEN].map((e) => (
            <option key={e} value={e}>
              {NOMBRE_ESTADO_CASO[e]}
            </option>
          ))}
        </CampoOpciones>
        <CampoOpciones
          id="caso-asignada"
          etiqueta="Lo atiende"
          obligatorio
          tamano="captura"
          disabled={guardando}
          value={asignada ?? actual}
          onChange={(e) => {
            setAsignada(e.target.value)
            setExito(null)
          }}
        >
          <option value="">Nadie todavía</option>
          {actual && !opciones.some((o) => o.id === actual) ? <option value={actual}>Otra persona del equipo</option> : null}
          {opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </CampoOpciones>
        <AvisosGuardado error={error} exito={exito} />
        <Boton type="submit" variante="secundario" tamano="captura" ancho ocupado={guardando} textoOcupado="Guardando…">
          Guardar cambios
        </Boton>
      </form>
    </Seccion>
  )
}
