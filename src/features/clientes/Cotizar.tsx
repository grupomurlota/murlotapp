import { useCallback, useId, useRef, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { Confirmar } from '../../components/Confirmar'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { codigoError, conDosDecimales, guardarConFolio, type ConceptoCotizacion } from '../../lib/dominio/solicitudes'
import { aNumero } from '../../lib/routines/calcular'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { ErrorCarga } from '../admin/Avisos'
import { textoONulo } from '../admin/datosCatalogos'
import { useCarga } from '../admin/useCarga'
import { nuevoId } from '../centros/captura/logica'
import { pesos } from '../centros/operacion/categoriasCaja'
import { ConceptosCotizacion } from './ConceptosCotizacion'
import { fechaMal, mensajeErrorClientes } from './datosClientes'
import { cargarCotizaciones, enviarCotizacion, retirarCotizacion, type AvisoCambio, type Cotizacion, type SolicitudEquipo } from './datosSolicitudes'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  solicitud: SolicitudEquipo
  /** Administración. Dirección solo la ve. */
  puedeCotizar: boolean
  alTerminar: (aviso: AvisoCambio) => void
}

/** La cotización de una solicitud, con montos (RF-POR-08). Solo se monta para Dirección y Administración. */
export function Cotizar({ cliente, solicitud, puedeCotizar, alTerminar }: Props) {
  const { id, estado } = solicitud
  const cargar = useCallback(() => cargarCotizaciones(cliente, id), [cliente, id])
  const { datos, cargando, error, recargar } = useCarga(cargar)
  const [modo, setModo] = useState<'enviar' | 'retirar' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [errorRetirar, setErrorRetirar] = useState<string | null>(null)
  const boton = useRef<HTMLButtonElement>(null)

  const terminar = (aviso: AvisoCambio) => {
    setModo(null)
    recargar()
    alTerminar(aviso)
  }

  async function retirar(cotizacion: Cotizacion) {
    setOcupado(true)
    setErrorRetirar(null)
    try {
      await retirarCotizacion(cliente, cotizacion.id)
      terminar({ exito: `Retiramos la cotización ${cotizacion.numero}. Ya puedes mandar otra.` })
    } catch (e) {
      // 22023: cambió mientras la veías (por ejemplo, el cliente la aceptó).
      if (codigoError(e) === '22023') terminar({ error: mensajeErrorClientes(e) })
      else setErrorRetirar(mensajeErrorClientes(e))
    } finally {
      setOcupado(false)
    }
  }

  const vigente = datos?.find((c) => !c.retirada_en)
  const vencida = vigente !== undefined && !vigente.aceptada_en && vigente.vigente_hasta < fechaHoyMexico()
  // Mientras se vuelve a leer no se ofrece: puede que ya haya una.
  const porCotizar = datos !== null && !cargando && !vigente && estado === 'recibida'

  return (
    <Seccion titulo="Cotización" detalle={vigente ? `Número ${vigente.numero}` : 'Los montos solo los ven Dirección, Administración y el administrador del cliente.'}>
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : !datos ? <Cargando texto="Cargando la cotización…" /> : null}
      {vigente ? (
        <>
          <ConceptosCotizacion conceptos={vigente.conceptos} total={vigente.total} />
          {vencida ? (
            <Aviso tipo="atencion" titulo={`Venció el ${fechaConAnio(vigente.vigente_hasta)}`}>
              El cliente ya no la puede aceptar. Para actualizarla, retírala y manda otra.
            </Aviso>
          ) : (
            <p className="text-lg leading-snug">
              {vigente.aceptada_en
                ? `El cliente la aceptó el ${fechaConAnio(fechaHoyMexico(new Date(vigente.aceptada_en)))}.`
                : `El cliente la puede aceptar hasta el ${fechaConAnio(vigente.vigente_hasta)}.`}
            </p>
          )}
          {vigente.nota_interna ? (
            <p className="text-lg leading-snug wrap-anywhere whitespace-pre-line">
              <span className="font-bold">Nota interna:</span> {vigente.nota_interna}
            </p>
          ) : null}
          {puedeCotizar && estado === 'cotizada' && !vigente.aceptada_en ? (
            modo === 'retirar' ? (
              <Confirmar
                pregunta={`¿Retirar la cotización ${vigente.numero}?`}
                textoConfirmar="Sí, retirar"
                ocupado={ocupado}
                error={errorRetirar}
                alConfirmar={() => void retirar(vigente)}
                alCancelar={() => setModo(null)}
                disparador={boton}
              >
                El cliente deja de verla. Después puedes corregirla y mandar otra.
              </Confirmar>
            ) : (
              <div>
                <Boton
                  ref={boton}
                  variante="secundario"
                  onClick={() => {
                    setErrorRetirar(null)
                    setModo('retirar')
                  }}
                >
                  Retirar para corregirla
                </Boton>
              </div>
            )
          ) : null}
        </>
      ) : null}
      {porCotizar && !puedeCotizar ? <p className="text-lg">Todavía no hay cotización. La manda Administración.</p> : null}
      {porCotizar && puedeCotizar ? (
        modo === 'enviar' ? (
          <FormularioCotizacion
            cliente={cliente}
            solicitud={solicitud}
            // Al corregir, se parte de la que se retiró.
            anterior={datos[0]}
            alTerminar={terminar}
            alCancelar={() => setModo(null)}
            disparador={boton}
          />
        ) : (
          <div>
            <Boton ref={boton} onClick={() => setModo('enviar')}>
              Cotizar
            </Boton>
          </div>
        )
      ) : null}
    </Seccion>
  )
}

interface PropsFormulario {
  cliente: SupabaseClient
  solicitud: SolicitudEquipo
  anterior: Cotizacion | undefined
  alTerminar: (aviso: AvisoCambio) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Un concepto como se escribe. */
interface Renglon {
  clave: string
  descripcion: string
  cantidad: string
  unidad: string
  importe: string
}

const MAXIMO_CONCEPTOS = 50
const renglon = (c?: Partial<ConceptoCotizacion>): Renglon => ({
  clave: nuevoId(),
  descripcion: c?.descripcion ?? '',
  cantidad: c?.cantidad === undefined ? '' : String(c.cantidad),
  unidad: c?.unidad ?? '',
  importe: c?.importe === undefined ? '' : String(c.importe),
})

/** Importe de cero en adelante, con centavos; nulo si no lo es. */
function aImporte(texto: string): number | null {
  const n = aNumero(texto)
  return n !== null && n >= 0 && conDosDecimales(n) ? n : null
}

/**
 * Los conceptos salen de lo que pidió el cliente, menos lo que Murlota no vende. El total es la suma.
 * SUPUESTO: cada importe es el del renglón completo, con impuestos.
 */
function FormularioCotizacion({ cliente, solicitud, anterior, alTerminar, alCancelar, disparador }: PropsFormulario) {
  const id = useId()
  const [renglones, setRenglones] = useState<Renglon[]>(() =>
    anterior
      ? anterior.conceptos.map(renglon)
      : solicitud.lineas.filter((l) => l.vende_murlota).map((l) => renglon({ descripcion: l.nombre, cantidad: l.cantidad, unidad: l.unidad })),
  )
  const [vigente, setVigente] = useState('')
  const [nota, setNota] = useState(anterior?.nota_interna ?? '')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const idCotizacion = useRef('')
  /** Lo que se mandó sin saber si llegó. */
  const sinRespuesta = useRef<string | null>(null)
  const deCampo = (campo: string) => (errores[campo] ? [errores[campo]] : [])

  // En centavos: con pesos y decimales, 0.1 + 0.2 no da 0.3.
  const total = renglones.reduce((suma, r) => suma + Math.round((aImporte(r.importe) ?? 0) * 100), 0) / 100
  const cambiar = (clave: string, campo: keyof Renglon) => (valor: string) =>
    setRenglones((todos) => todos.map((r) => (r.clave === clave ? { ...r, [campo]: valor } : r)))

  function preparar(formulario: HTMLFormElement) {
    const mal: [campo: string, mensaje: string][] = []
    const conceptos = renglones.map((r): ConceptoCotizacion => {
      const cantidad = aNumero(r.cantidad)
      const importe = aImporte(r.importe)
      if (r.descripcion.trim() === '') mal.push([`descripcion-${r.clave}`, 'Escribe qué es.'])
      if (!cantidad || cantidad < 0) mal.push([`cantidad-${r.clave}`, 'Escribe un número mayor que cero.'])
      if (importe === null) mal.push([`importe-${r.clave}`, 'Escribe el importe del renglón, con hasta dos decimales.'])
      return { descripcion: r.descripcion.trim(), cantidad: cantidad ?? 0, unidad: r.unidad.trim(), importe: importe ?? 0 }
    })
    if (mal.length === 0 && total <= 0) mal.push([`importe-${renglones[0]!.clave}`, 'El total debe ser mayor que cero.'])
    if (vigente === '' || fechaMal(formulario, 'vigente')) mal.push(['vigente', 'Escribe la fecha completa. No puede ser antes de hoy.'])
    setErrores(Object.fromEntries(mal))
    if (mal[0]) {
      document.getElementById(`${id}-${mal[0][0]}`)?.focus()
      return null
    }
    const datos = { conceptos, total, vigente_hasta: vigente, nota_interna: textoONulo(nota) }
    const firma = JSON.stringify(datos)
    return async () => {
      if (sinRespuesta.current && sinRespuesta.current !== firma) {
        // El envío anterior no contestó y después cambió algo: si sí llegó, lo nuevo no se guardaría.
        const ya = (await cargarCotizaciones(cliente, solicitud.id)).find((c) => c.id === idCotizacion.current)
        if (ya) return alTerminar({ error: `Tu primer envío sí llegó, por ${pesos.format(ya.total)} y sin tus últimos cambios. Para corregirla, retírala y manda otra.` })
      }
      sinRespuesta.current = firma
      const { numero } = await guardarConFolio(idCotizacion, nuevoId, (nuevo) => enviarCotizacion(cliente, nuevo, solicitud.id, datos)).catch((e: unknown) => {
        // Con código, la base contestó que no la guardó.
        if (codigoError(e)) sinRespuesta.current = null
        throw e
      })
      alTerminar({ exito: `Mandamos la cotización ${numero}. El cliente ya la puede ver.` })
    }
  }

  return (
    <MarcoFormulario titulo="Nueva cotización" textoGuardar="Mandar la cotización" preparar={preparar} alCancelar={alCancelar} disparador={disparador}>
      <p className="text-base text-tinta-2">Pon el importe de cada renglón completo, con impuestos. Los productos que Murlota no vende no se cotizan.</p>
      {renglones.map((r, i) => (
        <fieldset key={r.clave} className="flex min-w-0 flex-col gap-3 border-t-2 border-linea pt-3">
          <legend className="sr-only">{`Concepto ${i + 1}`}</legend>
          <CampoTexto
            id={`${id}-descripcion-${r.clave}`}
            etiqueta="Concepto"
            obligatorio
            tamano="normal"
            valor={r.descripcion}
            onCambio={cambiar(r.clave, 'descripcion')}
            errores={deCampo(`descripcion-${r.clave}`)}
            maxLength={200}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <CampoTexto
              id={`${id}-cantidad-${r.clave}`}
              etiqueta="Cantidad"
              obligatorio
              tamano="normal"
              inputMode="decimal"
              autoComplete="off"
              valor={r.cantidad}
              onCambio={cambiar(r.clave, 'cantidad')}
              errores={deCampo(`cantidad-${r.clave}`)}
            />
            <CampoTexto id={`${id}-unidad-${r.clave}`} etiqueta="Unidad" tamano="normal" valor={r.unidad} onCambio={cambiar(r.clave, 'unidad')} maxLength={200} />
            <CampoTexto
              id={`${id}-importe-${r.clave}`}
              etiqueta="Importe"
              tipo="monto"
              obligatorio
              tamano="normal"
              valor={r.importe}
              onCambio={cambiar(r.clave, 'importe')}
              errores={deCampo(`importe-${r.clave}`)}
            />
          </div>
          {renglones.length > 1 ? (
            <Boton
              variante="enlace"
              className="self-start"
              aria-label={`Quitar ${r.descripcion || `el concepto ${i + 1}`}`}
              onClick={() => setRenglones((todos) => todos.filter((x) => x.clave !== r.clave))}
            >
              Quitar
            </Boton>
          ) : null}
        </fieldset>
      ))}
      {renglones.length < MAXIMO_CONCEPTOS ? (
        <Boton variante="secundario" className="self-start" onClick={() => setRenglones((todos) => [...todos, renglon()])}>
          <Icono nombre="sumar" className="size-5" />
          Agregar otro concepto
        </Boton>
      ) : null}
      <CampoTexto
        id={`${id}-vigente`}
        name="vigente"
        etiqueta="El cliente la puede aceptar hasta el"
        tipo="fecha"
        obligatorio
        tamano="normal"
        min={fechaHoyMexico()}
        valor={vigente}
        onCambio={setVigente}
        errores={deCampo('vigente')}
      />
      <CampoTexto
        id={`${id}-nota`}
        etiqueta="Nota interna"
        tipo="multilinea"
        tamano="normal"
        valor={nota}
        onCambio={setNota}
        maxLength={2000}
        ayuda="Solo la ven Dirección y Administración. El cliente no."
      />
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 border-t-2 border-noche pt-2 text-lg font-bold">
        Total <output className="font-titulo text-2xl font-extrabold text-noche tabular-nums">{pesos.format(total)}</output>
      </p>
    </MarcoFormulario>
  )
}
