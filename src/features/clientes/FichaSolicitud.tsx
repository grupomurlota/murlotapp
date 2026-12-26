import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { POR_MEDIO } from '../../lib/dominio/medios'
import { cantidadConUnidad, codigoError, type EstadoSolicitud } from '../../lib/dominio/solicitudes'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { fechaMal, mensajeErrorClientes } from './datosClientes'
import { avanzarSolicitud, noLoVende, type AvisoCambio, type PorRenovar, type SolicitudEquipo } from './datosSolicitudes'
import { InsigniaPorRenovar } from './InsigniaPorRenovar'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  solicitud: SolicitudEquipo
  /** Programa, marca como entregada y cancela. */
  puedeAvanzar: boolean
  /** Si su cotización ya no está vigente. En Centros no se pregunta. */
  porRenovar?: PorRenovar
  /** Algo cambió, o la base dijo por qué no: la pantalla lo dice y vuelve a leer. */
  alTerminar: (aviso: AvisoCambio) => void
  /** La cotización, entre lo que pidió y los botones. */
  children?: ReactNode
}

const QUE_SIGUE: Record<EstadoSolicitud, string> = {
  recibida: 'Recibida. Falta que Administración mande la cotización.',
  cotizada: 'Cotizada. Falta que el cliente la acepte.',
  confirmada: 'Confirmada por el cliente. Falta programar la entrega.',
  programada: 'Programada. Falta entregarla.',
  entregada: 'Entregada.',
  cancelada: 'Cancelada.',
}

/** Una solicitud para el equipo, sin montos: en qué va, lo que pidió y el siguiente paso. La usan el Mando y Centros. */
export function FichaSolicitud({ cliente, solicitud: s, puedeAvanzar, porRenovar, alTerminar, children }: Props) {
  const [modo, setModo] = useState<'programar' | 'entregada' | 'cancelada' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const botonPaso = useRef<HTMLButtonElement>(null)
  const botonCancelar = useRef<HTMLButtonElement>(null)

  const abrir = (nuevo: typeof modo) => {
    setError(null)
    setModo(nuevo)
  }

  async function marcar(estado: 'entregada' | 'cancelada') {
    setOcupado(true)
    setError(null)
    try {
      await avanzarSolicitud(cliente, s.id, estado)
      setModo(null)
      alTerminar({ exito: estado === 'entregada' ? `Marcamos ${s.folio} como entregada.` : `Cancelamos ${s.folio}.` })
    } catch (e) {
      if (codigoError(e) === '22023') {
        // Cambió mientras la veías: se dice por qué y se trae como está ahora.
        setModo(null)
        alTerminar({ error: mensajeErrorClientes(e) })
      } else setError(mensajeErrorClientes(e))
    } finally {
      setOcupado(false)
    }
  }

  const datos: [string, string | null][] = [
    ['Granja', s.granja],
    ['Entrega programada', s.fecha_programada && fechaConAnio(s.fecha_programada)],
    ['La quiere para el', s.fecha_deseada && fechaConAnio(s.fecha_deseada)],
    ['Lugar de entrega', s.lugar_entrega],
    ['Llegó el', `${fechaConAnio(fechaHoyMexico(new Date(s.creado_en)))}${s.medio ? `, ${POR_MEDIO[s.medio]}` : ''}`],
    ['Lo que nos dijo', s.notas_cliente],
  ]
  const confirmacion = { ocupado, error, alCancelar: () => abrir(null) }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-1 text-lg leading-snug">
        {porRenovar ? <InsigniaPorRenovar estado={porRenovar} /> : null}
        <p className="font-bold">{porRenovar ? 'Administración la retira y manda otra.' : QUE_SIGUE[s.estado]}</p>
        {s.medio && s.estado === 'cotizada' ? <p>El cliente la acepta en su portal.</p> : null}
      </div>
      <ListaFilas aria-label="Productos">
        {s.lineas.map((l) => (
          <FilaLista
            key={l.producto_id}
            titulo={l.nombre}
            detalle={cantidadConUnidad(l.cantidad, l.unidad)}
            masDetalle={l.vende_murlota ? null : noLoVende(l.proveedor_recomendado)}
          />
        ))}
      </ListaFilas>
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {datos.map(([nombre, valor]) =>
          valor ? (
            <div key={nombre} className="min-w-0">
              <dt className="text-base text-tinta-2">{nombre}</dt>
              <dd className="text-lg leading-snug font-bold wrap-anywhere whitespace-pre-line">{valor}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {children}
      {puedeAvanzar && s.estado !== 'entregada' && s.estado !== 'cancelada' ? (
        modo === 'programar' ? (
          <Programar cliente={cliente} solicitud={s} alTerminar={alTerminar} alCancelar={() => abrir(null)} disparador={botonPaso} />
        ) : modo === 'entregada' ? (
          <Confirmar
            {...confirmacion}
            pregunta={`¿Ya se entregó ${s.folio}?`}
            textoConfirmar="Sí, ya se entregó"
            peligro={false}
            alConfirmar={() => void marcar('entregada')}
            disparador={botonPaso}
          >
            El cliente la verá como entregada. Ya no se podrá cambiar.
          </Confirmar>
        ) : modo === 'cancelada' ? (
          <Confirmar
            {...confirmacion}
            pregunta={`¿Cancelar ${s.folio}?`}
            textoConfirmar="Sí, cancelar la solicitud"
            textoCancelar="No, dejarla como está"
            alConfirmar={() => void marcar('cancelada')}
            disparador={botonCancelar}
          >
            El cliente la verá como cancelada. Ya no se podrá cambiar.
          </Confirmar>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {s.estado === 'confirmada' ? (
              <Boton ref={botonPaso} onClick={() => abrir('programar')}>
                Programar la entrega
              </Boton>
            ) : s.estado === 'programada' ? (
              <>
                <Boton ref={botonPaso} onClick={() => abrir('entregada')}>
                  Marcar como entregada
                </Boton>
                <Boton variante="secundario" onClick={() => abrir('programar')}>
                  Cambiar la fecha
                </Boton>
              </>
            ) : null}
            <Boton ref={botonCancelar} variante="peligro" onClick={() => abrir('cancelada')}>
              Cancelar la solicitud
            </Boton>
          </div>
        )
      ) : null}
    </div>
  )
}

interface PropsProgramar {
  cliente: SupabaseClient
  solicitud: SolicitudEquipo
  alTerminar: Props['alTerminar']
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

function Programar({ cliente, solicitud, alTerminar, alCancelar, disparador }: PropsProgramar) {
  const id = useId()
  const [fecha, setFecha] = useState(solicitud.fecha_programada ?? '')
  const [falta, setFalta] = useState(false)

  function preparar(formulario: HTMLFormElement) {
    const mal = fecha === '' || fechaMal(formulario, 'fecha')
    setFalta(mal)
    if (mal) {
      document.getElementById(id)?.focus()
      return null
    }
    return async () => {
      await avanzarSolicitud(cliente, solicitud.id, 'programada', fecha)
      alCancelar()
      alTerminar({ exito: `Programamos ${solicitud.folio} para el ${fechaConAnio(fecha)}.` })
    }
  }

  return (
    <MarcoFormulario titulo="Programar la entrega" textoGuardar="Guardar la fecha" preparar={preparar} alCancelar={alCancelar} disparador={disparador}>
      <CampoTexto
        id={id}
        name="fecha"
        etiqueta="Fecha de entrega"
        tipo="fecha"
        obligatorio
        tamano="normal"
        min={fechaHoyMexico()}
        valor={fecha}
        onCambio={setFecha}
        ayuda="El cliente la verá en el portal."
        errores={falta ? ['Escribe la fecha completa. No puede ser antes de hoy.'] : []}
      />
    </MarcoFormulario>
  )
}
