import { useCallback, useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoNumero } from '../../components/CampoNumero'
import { CampoTexto } from '../../components/CampoTexto'
import { FotoEvidencia } from '../../components/FotoEvidencia'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { MensajeCampo } from '../../components/MensajeCampo'
import { BUCKET_PORTAL, MAXIMO_FOTOS } from '../../lib/dominio/casos'
import { fechaCorta, fechaLarga, sumarDiasFecha } from '../../lib/dominio/fechas'
import type { EstadoEntrega, LineaEntrega } from '../../lib/dominio/pedidos'
import { cantidadConUnidad, conDosDecimales } from '../../lib/dominio/solicitudes'
import type { PayloadEntrega } from '../../lib/offline/db'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { aNumero } from '../../lib/routines/calcular'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { CampoOpciones } from '../admin/Campos'
import { textoONulo } from '../admin/datosCatalogos'
import { useCarga } from '../admin/useCarga'
import type { FotoNueva } from '../casos/enviar'
import { FotosMensaje } from '../casos/FotosMensaje'
import { nuevoId } from '../centros/captura/logica'
import { fechaMal } from './datosClientes'
import { cargarRecepciones, DIAS_ADELANTE, opcionesDeEntrega, type CambioEntrega, type Entrega, type Origen, type Recepcion } from './datosPedidos'
import { MarcoFormulario } from './MarcoFormulario'

const OPCIONES: Record<EstadoEntrega, { etiqueta: string; detalle?: string }> = {
  entregada: { etiqueta: 'Ya se entregó' },
  programada: { etiqueta: 'Será otro día' },
  cancelada: { etiqueta: 'No se va a entregar', detalle: 'El cliente la verá como cancelada.' },
}
const FECHA_MINIMA = '2026-01-01'
const MAXIMA_CANTIDAD = 1_000_000
const MAXIMO_ORIGENES = 20
const LARGO_NOTA = 500

const CAMPOS_ORIGEN = [
  ['productor', 'Productor'],
  ['comunidad', 'Comunidad'],
  ['municipio', 'Municipio'],
  ['estado', 'Estado'],
] as const
type OrigenEnPantalla = Origen & { clave: string }

/** Lo que la persona ya había escrito y no se envió. */
export interface Previo {
  p: PayloadEntrega['p']
  fotos: FotoNueva[]
}

interface Props {
  cliente: SupabaseClient
  entrega: Entrega
  /** Se abre con esto en lugar de lo que trae la entrega. */
  previo?: Previo
  /** Si falla, lo escrito sigue aquí. */
  guardar: (cambio: CambioEntrega, nuevas: FotoNueva[]) => Promise<void>
  /** Ya quedó guardada: qué se hizo, en palabras. */
  alTerminar: (exito: string) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Una entrega de un pedido: se entregó, cambia de fecha o no va. La usan el Mando y Centros. */
export function RegistrarEntrega({ cliente, entrega: e, previo, guardar, alTerminar, alCancelar, disparador }: Props) {
  const id = useId()
  const hoy = fechaHoyMexico()
  const ultimoDia = sumarDiasFecha(hoy, DIAS_ADELANTE)
  // Si alguien más la canceló y la persona ya había anotado que sí se entregó, puede confirmarlo.
  const opciones: EstadoEntrega[] = e.estado === 'cancelada' && previo?.p.estado === 'entregada' ? ['entregada', 'programada'] : opcionesDeEntrega(e)
  const yaEntregada = e.estado === 'entregada'
  // Lo que la persona había escrito, si todavía se puede hacer: a una que alguien más ya entregó solo se le corrige.
  const [escrito] = useState(previo && opciones.includes(previo.p.estado) ? previo.p : null)
  const inicial = escrito ?? e
  const entregadas = inicial.estado === 'entregada' ? inicial.lineas : null
  const esElMismo = (a: LineaEntrega) => (b: LineaEntrega) => a.nombre === b.nombre && a.unidad === b.unidad
  // Lo que pide el pedido, y lo que se entregó aunque ya no esté en él.
  const [productos] = useState([...e.pedidas, ...(entregadas ?? e.lineas).filter((l) => !e.pedidas.some(esElMismo(l)))])

  const [estado, setEstado] = useState<EstadoEntrega | null>(escrito?.estado ?? (opciones.length === 1 ? opciones[0]! : e.fecha_efectiva <= hoy ? 'entregada' : null))
  const [entregadaEl, setEntregadaEl] = useState(entregadas || inicial.fecha_efectiva <= hoy ? inicial.fecha_efectiva : hoy)
  const [otroDia, setOtroDia] = useState(inicial.fecha_efectiva >= hoy ? inicial.fecha_efectiva : '')
  const [cantidades, setCantidades] = useState(() => productos.map((p) => (entregadas ? String(entregadas.find(esElMismo(p))?.cantidad ?? 0) : '')))
  const [origenes, setOrigenes] = useState<OrigenEnPantalla[]>(() => inicial.origenes.map((o) => ({ ...o, clave: nuevoId() })))
  const [guardadas, setGuardadas] = useState(inicial.fotos)
  const [fotos, setFotos] = useState<FotoNueva[]>(previo?.fotos ?? [])
  const [procesando, setProcesando] = useState(false)
  const [notaCliente, setNotaCliente] = useState(inicial.nota_cliente ?? '')
  const [notaInterna, setNotaInterna] = useState(inicial.nota_interna ?? '')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const deCampo = (campo: string) => (errores[campo] ? [errores[campo]] : [])

  function preparar(formulario: HTMLFormElement) {
    if (procesando) return null
    // En el orden de la pantalla: el foco va al primero con error.
    const mal: [campo: string, mensaje: string][] = []
    if (!estado) mal.push(['estado', 'Elige qué pasó con esta entrega.'])
    const cuanto = productos.map((p, i) => ({ ...p, cantidad: aNumero(cantidades[i] ?? '') ?? NaN }))
    if (estado === 'entregada') {
      if (entregadaEl === '' || fechaMal(formulario, 'entregadaEl')) mal.push(['entregadaEl', 'Escribe la fecha completa. No puede ser después de hoy.'])
      cuanto.forEach(({ cantidad }, i) => {
        if (!(cantidad >= 0 && cantidad <= MAXIMA_CANTIDAD) || !conDosDecimales(cantidad)) mal.push([`cantidad-${i}`, 'Escribe cuánto se entregó. Si no se entregó, pon 0.'])
      })
      if (cuanto.every((l) => l.cantidad === 0)) mal.push(['cantidad-0', 'Si no se entregó nada, elige arriba «Será otro día» o «No se va a entregar».'])
      if (guardadas.length + fotos.length > MAXIMO_FOTOS) mal.push(['fotos', `Solo caben ${MAXIMO_FOTOS} fotos. Quita las que sobran.`])
      for (const o of origenes) {
        for (const [campo] of CAMPOS_ORIGEN) if (o[campo].trim() === '') mal.push([`${o.clave}-${campo}`, 'Falta este dato. Si no lo sabes, quita este origen.'])
      }
    }
    if (estado === 'programada' && (otroDia === '' || fechaMal(formulario, 'otroDia'))) mal.push(['otroDia', `Escribe la fecha completa, de hoy al ${fechaLarga(ultimoDia)}.`])
    setErrores(Object.fromEntries(mal))
    if (mal[0] || !estado) {
      document.getElementById(`${id}-${mal[0]?.[0]}`)?.focus()
      return null
    }
    const seEntrego = estado === 'entregada'
    const cambio = {
      estado,
      fecha_efectiva: seEntrego ? entregadaEl : estado === 'programada' ? otroDia : e.fecha_efectiva,
      lineas: seEntrego ? cuanto.filter((l) => l.cantidad > 0) : [],
      // El cliente no la recibe mientras la entrega está por hacerse.
      nota_cliente: estado === 'programada' ? null : textoONulo(notaCliente),
      nota_interna: textoONulo(notaInterna),
      fotos: seEntrego ? guardadas : [],
      origenes: seEntrego
        ? origenes.map((o) => ({ captura_id: o.captura_id, productor: o.productor.trim(), comunidad: o.comunidad.trim(), municipio: o.municipio.trim(), estado: o.estado.trim() }))
        : [],
    }
    return async () => {
      await guardar(cambio, seEntrego ? fotos : [])
      alTerminar(
        seEntrego
          ? `Guardamos la entrega de ${e.nombre}.`
          : estado === 'programada'
            ? `La entrega de ${e.nombre} quedó para el ${fechaLarga(otroDia)}.`
            : `Cancelamos la entrega de ${e.nombre}.`,
      )
    }
  }

  return (
    <MarcoFormulario
      titulo={`Entrega de ${e.nombre}`}
      textoGuardar={procesando ? 'Preparando foto…' : 'Guardar'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <p className="text-lg leading-snug">{`${yaEntregada ? 'Se entregó' : e.fecha_efectiva < hoy ? 'Tocaba' : 'Toca'} el ${fechaLarga(e.fecha_efectiva)}.`}</p>
      {opciones.length > 1 ? (
        <CampoEleccion
          id={`${id}-estado`}
          etiqueta="¿Qué pasó?"
          obligatorio
          modo="una"
          opciones={opciones.map((valor) => ({ valor, ...OPCIONES[valor] }))}
          valor={estado}
          onCambio={(v) => setEstado(v as EstadoEntrega)}
          errores={deCampo('estado')}
        />
      ) : null}
      {estado === 'entregada' ? (
        <>
          <CampoTexto
            id={`${id}-entregadaEl`}
            name="entregadaEl"
            etiqueta="¿Qué día se entregó?"
            tipo="fecha"
            obligatorio
            min={FECHA_MINIMA}
            max={hoy}
            valor={entregadaEl}
            onCambio={setEntregadaEl}
            errores={deCampo('entregadaEl')}
          />
          {productos.map((p, i) => (
            <CampoNumero
              key={`${p.nombre}/${p.unidad}`}
              id={`${id}-cantidad-${i}`}
              etiqueta={`${p.nombre} que se entregó`}
              obligatorio
              decimal
              unidad={p.unidad}
              max={MAXIMA_CANTIDAD}
              atajo={p.cantidad > 0 ? { texto: `Lo del pedido: ${cantidadConUnidad(p.cantidad, p.unidad)}`, valor: p.cantidad } : null}
              valor={cantidades[i] ?? ''}
              onCambio={(v) => setCantidades((antes) => antes.map((x, j) => (j === i ? v : x)))}
              errores={deCampo(`cantidad-${i}`)}
            />
          ))}
          <Seccion titulo="Fotos (opcional)" nivel={3}>
            <p className="text-lg leading-snug">El cliente las ve. Que se vea el huevo o la entrega, sin personas.</p>
            {guardadas.map((ruta, i) => (
              <div key={ruta}>
                <FotoEvidencia ruta={ruta} bucket={BUCKET_PORTAL} alt={`Foto guardada ${i + 1}`} cargar />
                <Boton
                  variante="enlace"
                  onClick={() => {
                    setGuardadas((antes) => antes.filter((x) => x !== ruta))
                    document.getElementById(`${id}-fotos`)?.focus()
                  }}
                >
                  Quitar <span className="sr-only">foto guardada {i + 1}</span>
                </Boton>
              </div>
            ))}
            <FotosMensaje id={`${id}-fotos`} fotos={fotos} onCambio={setFotos} guardadas={guardadas.length} procesando={procesando} onProcesando={setProcesando} />
            <MensajeCampo id={`${id}-fotos-de-mas`} tipo="error" mensajes={deCampo('fotos')} />
          </Seccion>
          <Origenes id={id} cliente={cliente} entrega={e} origenes={origenes} onCambio={setOrigenes} deCampo={deCampo} />
        </>
      ) : estado === 'programada' ? (
        <CampoTexto
          id={`${id}-otroDia`}
          name="otroDia"
          etiqueta="¿Qué día se entregará?"
          tipo="fecha"
          obligatorio
          min={hoy}
          max={ultimoDia}
          valor={otroDia}
          onCambio={setOtroDia}
          errores={deCampo('otroDia')}
        />
      ) : null}
      {estado ? (
        <>
          {estado === 'programada' ? null : (
            <CampoTexto
              id={`${id}-nota-cliente`}
              etiqueta="Nota para el cliente"
              tipo="multilinea"
              renglones={2}
              maxLength={LARGO_NOTA}
              ayuda="La lee tal como la escribas. Sin nombres de productores."
              valor={notaCliente}
              onCambio={setNotaCliente}
            />
          )}
          <CampoTexto
            id={`${id}-nota-interna`}
            etiqueta="Nota interna"
            tipo="multilinea"
            renglones={2}
            maxLength={LARGO_NOTA}
            ayuda="Solo la ve el equipo. Sin montos."
            valor={notaInterna}
            onCambio={setNotaInterna}
          />
        </>
      ) : null}
    </MarcoFormulario>
  )
}

const textoRecepcion = (r: Recepcion) =>
  [r.productor, fechaCorta(r.fecha), r.piezas === null ? null : cantidadConUnidad(r.piezas, 'piezas')].filter(Boolean).join(', ')

interface PropsOrigenes {
  id: string
  cliente: SupabaseClient
  entrega: Entrega
  origenes: OrigenEnPantalla[]
  onCambio: (cambio: (antes: OrigenEnPantalla[]) => OrigenEnPantalla[]) => void
  deCampo: (campo: string) => string[]
}

/** De dónde viene el huevo: se toma de lo recibido en acopio o se escribe. */
function Origenes({ id, cliente, entrega: { pedido_id: pedidoId, centro_id: centroId }, origenes, onCambio, deCampo }: PropsOrigenes) {
  const enLinea = useEnLinea()
  const cargar = useCallback(async () => (centroId && enLinea ? cargarRecepciones(cliente, pedidoId) : []), [cliente, pedidoId, centroId, enLinea])
  const { datos, error, recargar } = useCarga(cargar)
  const libres = datos?.filter((r) => !origenes.some((o) => o.captura_id === r.captura_id)) ?? []
  const caben = origenes.length < MAXIMO_ORIGENES

  const agregar = (r?: Recepcion) => {
    const clave = nuevoId()
    onCambio((antes) => [
      ...antes,
      {
        clave,
        captura_id: r?.captura_id ?? null,
        productor: r?.productor ?? '',
        comunidad: r?.comunidad ?? '',
        municipio: r?.municipio ?? '',
        estado: r?.estado ?? '',
      },
    ])
    // Los campos nuevos se dibujan después de este toque.
    if (!r) requestAnimationFrame(() => document.getElementById(`${id}-${clave}-productor`)?.focus())
  }

  return (
    <Seccion titulo="De dónde viene el huevo (opcional)" nivel={3}>
      <p className="text-lg leading-snug">El cliente ve la comunidad, el municipio y el estado. Nunca ve al productor.</p>
      {!enLinea ? (
        <Aviso tipo="info" icono="sinSenal">
          Sin señal no podemos traer lo recibido en acopio. Escribe el origen, o agrégalo después.
        </Aviso>
      ) : error ? (
        <Aviso
          tipo="atencion"
          accion={
            <Boton variante="enlace" onClick={recargar}>
              Volver a cargar
            </Boton>
          }
        >
          No pudimos traer lo recibido en acopio. Puedes escribirlo.
        </Aviso>
      ) : null}
      {origenes.map((o, i) => (
        <fieldset key={o.clave} className="flex min-w-0 flex-col gap-3 border-t-2 border-linea pt-3">
          <legend className="float-left w-full text-lg font-bold">{`Origen ${i + 1}`}</legend>
          {CAMPOS_ORIGEN.map(([campo, etiqueta]) => (
            <CampoTexto
              key={campo}
              id={`${id}-${o.clave}-${campo}`}
              etiqueta={etiqueta}
              obligatorio
              // El de una recepción es quien la entregó.
              readOnly={campo === 'productor' && o.captura_id !== null}
              maxLength={200}
              autoComplete="off"
              valor={o[campo]}
              onCambio={(v) => onCambio((antes) => antes.map((x) => (x.clave === o.clave ? { ...x, [campo]: v } : x)))}
              errores={deCampo(`${o.clave}-${campo}`)}
            />
          ))}
          <Boton
            variante="enlace"
            className="self-start"
            onClick={() => {
              onCambio((antes) => antes.filter((x) => x.clave !== o.clave))
              document.getElementById(`${id}-escribir`)?.focus()
            }}
          >
            Quitar <span className="sr-only">origen {i + 1}</span>
          </Boton>
        </fieldset>
      ))}
      {caben && libres.length > 0 ? (
        <CampoOpciones
          id={`${id}-recepcion`}
          etiqueta="Tomar de lo recibido en acopio"
          tamano="captura"
          ayuda="Al elegir una recepción se agrega arriba."
          value=""
          onChange={(ev) => agregar(libres.find((r) => r.captura_id === ev.target.value))}
        >
          <option value="">Elige una recepción</option>
          {libres.map((r) => (
            <option key={r.captura_id} value={r.captura_id}>
              {textoRecepcion(r)}
            </option>
          ))}
        </CampoOpciones>
      ) : null}
      <Boton id={`${id}-escribir`} variante="secundario" tamano="captura" ancho disabled={!caben} onClick={() => agregar()}>
        <Icono nombre="sumar" className="size-6" />
        {caben ? 'Escribir un origen' : `Ya hay ${MAXIMO_ORIGENES} orígenes`}
      </Boton>
    </Seccion>
  )
}
