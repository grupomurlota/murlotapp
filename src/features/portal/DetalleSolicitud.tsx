import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useLocation, useParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { MensajeCampo } from '../../components/MensajeCampo'
import { Seccion } from '../../components/Seccion'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { POR_MEDIO } from '../../lib/dominio/medios'
import { cantidadConUnidad, codigoError } from '../../lib/dominio/solicitudes'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { usePantalla } from '../../lib/usePantalla'
import { AvisosGuardado } from '../admin/Avisos'
import { pesos } from '../centros/operacion/categoriasCaja'
import { ConceptosCotizacion } from '../clientes/ConceptosCotizacion'
import { usePortal, useRevisarPortal } from './contextoPortal'
import { textoEstado, textoProveedor, type CotizacionPortal, type SolicitudCompletaPortal } from './datosSolicitudes'
import { ErrorPedido } from './ErrorPedido'
import { mensajePortal, pedirPortal, usePedidoPortal } from './usePedidoPortal'

/** Portal → una solicitud (RF-POR-07): en qué va, su cotización (solo el administrador) y lo que pidió. */
export function DetalleSolicitud() {
  const { id = '' } = useParams()
  const { organizacion } = usePortal()
  return <Detalle key={`${organizacion.id} ${id}`} id={id} esAdministrador={organizacion.rol === 'cliente_admin'} />
}

function Detalle({ id, esAdministrador }: { id: string; esAdministrador: boolean }) {
  const { cliente } = useSesion()
  const revisar = useRevisarPortal()
  /** Lo que dijo «Nueva solicitud» al enviarla. */
  const alLlegar = (useLocation().state as { aviso?: string } | null)?.aviso ?? null
  const pedir = useCallback(
    async (c: SupabaseClient): Promise<{ solicitud: SolicitudCompletaPortal | null; cotizacion: CotizacionPortal | null }> => {
      try {
        const solicitud = await pedirPortal<SolicitudCompletaPortal>(c, 'portal_solicitud', { p_id: id })
        const conCotizacion = esAdministrador && solicitud.estado !== 'recibida' && solicitud.estado !== 'cancelada'
        return { solicitud, cotizacion: conCotizacion ? await pedirPortal<CotizacionPortal | null>(c, 'portal_cotizacion', { p_solicitud: id }) : null }
      } catch (e) {
        const codigo = codigoError(e)
        // 22P02: lo que trae la dirección no es un identificador.
        if (codigo !== '42501' && codigo !== '22P02') throw e
        void revisar()
        return { solicitud: null, cotizacion: null }
      }
    },
    [id, esAdministrador, revisar],
  )
  const pedido = usePedidoPortal(pedir)
  const { datos, recargar } = pedido
  const [preguntando, setPreguntando] = useState<'aceptar' | 'cancelar' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  /** Se dice en la pregunta y se puede volver a intentar. */
  const [errorPregunta, setErrorPregunta] = useState<string | null>(null)
  /** Lo que pasó, arriba de todo. */
  const [resultado, setResultado] = useState<{ exito?: string; error?: string }>(alLlegar ? { exito: alLlegar } : {})
  const botonAceptar = useRef<HTMLButtonElement>(null)
  const botonCancelar = useRef<HTMLButtonElement>(null)
  const arriba = useRef<HTMLDivElement>(null)
  usePantalla({ titulo: datos?.solicitud ? `Solicitud ${datos.solicitud.folio}` : undefined })

  // El botón que se tocó ya no está: el foco sube a donde dice qué pasó.
  const cambio = resultado.exito !== alLlegar || resultado.error !== undefined
  useEffect(() => {
    if (cambio && (resultado.exito || resultado.error)) arriba.current?.focus()
  }, [cambio, resultado])

  if (!datos) return pedido.error ? <ErrorPedido que="su solicitud" pedido={pedido} /> : <Cargando />
  const { solicitud: s, cotizacion: c } = datos
  if (!s) {
    return (
      <EstadoVacio
        nota="No encontramos esta solicitud"
        detalle="Puede ser de otra de sus organizaciones."
        accion={
          <EnlaceBoton to="/portal/solicitudes" variante="secundario">
            Ver mis solicitudes
          </EnlaceBoton>
        }
      />
    )
  }

  const preguntar = (que: typeof preguntando) => {
    setErrorPregunta(null)
    setPreguntando(que)
  }

  async function cambiar(funcion: string, parametros: object, exito: string) {
    setOcupado(true)
    setErrorPregunta(null)
    try {
      await pedirPortal<null>(cliente!, funcion, parametros)
      setPreguntando(null)
      setResultado({ exito })
      recargar()
    } catch (e) {
      const codigo = codigoError(e)
      if (codigo === '22023' || codigo === '42501') {
        // Cambió mientras la veía: se dice por qué y se trae como está ahora.
        setPreguntando(null)
        setResultado({ error: mensajePortal(e) })
        recargar()
      } else setErrorPregunta(mensajePortal(e))
    } finally {
      setOcupado(false)
    }
  }

  const vencida = c !== null && !c.aceptada_en && c.vigente_hasta < fechaHoyMexico()
  const enviada = fechaConAnio(fechaHoyMexico(new Date(s.creada_en)))
  const sePuedeAceptar = c !== null && s.estado === 'cotizada' && !c.aceptada_en && !vencida
  const entrega: [string, string | null | undefined][] = [
    ['Granja', s.granja],
    ['Entrega programada', s.fecha_programada && fechaConAnio(s.fecha_programada)],
    ['La quiere para el', s.fecha_deseada && fechaConAnio(s.fecha_deseada)],
    ['Lugar de entrega', s.lugar_entrega],
    s.medio ? ['La registramos a su petición', `${POR_MEDIO[s.medio]}, el ${enviada}`] : ['La envió el', enviada],
    ['Lo que nos dijo', s.notas],
  ]

  return (
    <div className="flex flex-col gap-6">
      <div ref={arriba} tabIndex={-1} className="flex scroll-mt-20 flex-col gap-4 focus:outline-none">
        <AvisosGuardado error={resultado.error ?? null} exito={resultado.exito} />
        <ErrorPedido que="lo más reciente de su solicitud" pedido={pedido} />
        <p className="font-titulo text-xl leading-tight font-extrabold text-balance text-noche">{textoEstado(s, esAdministrador)}</p>
      </div>

      {c ? (
        <Seccion titulo="Cotización" detalle={`Número ${c.numero}`}>
          <ConceptosCotizacion conceptos={c.conceptos} total={c.total} />
          {vencida && s.cotizacion ? (
            <p className="text-lg leading-snug">Esta cotización estuvo vigente hasta el {fechaConAnio(c.vigente_hasta)}.</p>
          ) : vencida ? (
            <Aviso tipo="atencion" titulo={`Venció el ${fechaConAnio(c.vigente_hasta)}`}>
              Comuníquese con nosotros para actualizarla.
            </Aviso>
          ) : (
            <p className="text-lg leading-snug">
              {c.aceptada_en ? `Aceptada el ${fechaConAnio(fechaHoyMexico(new Date(c.aceptada_en)))}.` : `Puede aceptarla hasta el ${fechaConAnio(c.vigente_hasta)}.`}
            </p>
          )}
          {vencida && s.cotizacion === 'vencida' ? (
            <>
              <MensajeCampo id="error-nueva" tipo="error" mensajes={errorPregunta && preguntando === null ? [errorPregunta] : []} />
              <Boton
                tamano="captura"
                ancho
                disabled={preguntando !== null}
                ocupado={ocupado && preguntando === null}
                textoOcupado="Enviando…"
                onClick={() => void cambiar('portal_pedir_cotizacion_nueva', { p_solicitud: s.id }, 'Anotamos que quiere una cotización nueva.')}
              >
                Pedir una cotización nueva
              </Boton>
            </>
          ) : null}
          {!sePuedeAceptar ? null : preguntando === 'aceptar' ? (
            <Confirmar
              pregunta={`¿Aceptar la cotización por ${pesos.format(c.total)}?`}
              textoConfirmar="Sí, aceptar"
              textoCancelar="Todavía no"
              peligro={false}
              tamano="captura"
              ocupado={ocupado}
              error={errorPregunta}
              alConfirmar={() => void cambiar('portal_aceptar_cotizacion', { p_cotizacion: c.id }, 'Aceptó la cotización. Aquí verá la fecha de entrega.')}
              alCancelar={() => preguntar(null)}
              disparador={botonAceptar}
            >
              Con esto confirma su solicitud. No se paga aquí.
            </Confirmar>
          ) : (
            <Boton ref={botonAceptar} tamano="captura" ancho disabled={preguntando !== null} onClick={() => preguntar('aceptar')}>
              Aceptar la cotización
            </Boton>
          )}
        </Seccion>
      ) : null}

      <Seccion titulo="Lo que pidió">
        <ListaFilas>
          {s.lineas.map((l, i) => (
            <FilaLista
              key={i}
              titulo={l.nombre}
              detalle={cantidadConUnidad(l.cantidad, l.unidad)}
              masDetalle={l.vende_murlota ? null : textoProveedor(l.proveedor_recomendado)}
            />
          ))}
        </ListaFilas>
      </Seccion>

      <Seccion titulo="Entrega">
        <dl className="flex flex-col gap-3">
          {entrega.map(([nombre, valor]) => (valor ? <Dato key={nombre} nombre={nombre}>{valor}</Dato> : null))}
        </dl>
      </Seccion>

      {!s.se_puede_cancelar ? null : preguntando === 'cancelar' ? (
        <Confirmar
          pregunta="¿Cancelar esta solicitud?"
          textoConfirmar="Sí, cancelar la solicitud"
          textoCancelar="No, dejarla como está"
          tamano="captura"
          ocupado={ocupado}
          error={errorPregunta}
          alConfirmar={() => void cambiar('portal_cancelar_solicitud', { p_id: s.id }, 'Cancelamos su solicitud.')}
          alCancelar={() => preguntar(null)}
          disparador={botonCancelar}
        >
          Si después la necesita, tendrá que hacer otra.
        </Confirmar>
      ) : (
        <Boton ref={botonCancelar} variante="peligro" tamano="captura" ancho disabled={preguntando !== null} onClick={() => preguntar('cancelar')}>
          Cancelar la solicitud
        </Boton>
      )}
    </div>
  )
}

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-base text-tinta-2">{nombre}</dt>
      <dd className="text-lg leading-snug font-bold wrap-anywhere whitespace-pre-line">{children}</dd>
    </div>
  )
}
