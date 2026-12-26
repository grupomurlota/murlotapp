import { useCallback, useId, useRef, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoNumero } from '../../components/CampoNumero'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { DIAS_PEDIDO, NOMBRE_FRECUENCIA, frecuenciaEnPalabras, type EstadoPedido, type FrecuenciaPedido } from '../../lib/dominio/pedidos'
import { conDosDecimales } from '../../lib/dominio/solicitudes'
import { nombreCentro } from '../../lib/nombreCentro'
import { aNumero } from '../../lib/routines/calcular'
import { fechaHoyMexico, type CentroResumen } from '../../lib/supabase/tipos'
import { ErrorCarga } from '../admin/Avisos'
import { CampoOpciones } from '../admin/Campos'
import { textoONulo } from '../admin/datosCatalogos'
import { useCarga } from '../admin/useCarga'
import { fechaMal, type Cliente } from './datosClientes'
import { guardarPedido, type Pedido } from './datosPedidos'
import { listarProductos } from './datosSolicitudes'
import { MarcoFormulario } from './MarcoFormulario'

const MAXIMO_PRODUCTOS = 10
const MAXIMA_CANTIDAD = 1_000_000
const FECHA_MINIMA = '2026-01-01'
const ESTADOS: readonly { valor: EstadoPedido; etiqueta: string; detalle?: string }[] = [
  { valor: 'activo', etiqueta: 'Activo' },
  { valor: 'pausado', etiqueta: 'En pausa', detalle: 'No salen entregas nuevas hasta que lo actives.' },
  { valor: 'terminado', etiqueta: 'Terminado', detalle: 'Ya no se podrá volver a abrir.' },
]

interface Props {
  cliente: SupabaseClient
  /** El que se cambia; sin él es uno nuevo. */
  pedido?: Pedido
  /** Las que pueden tener un pedido nuevo. */
  empresas: readonly Cliente[]
  /** Nombre de la empresa del pedido que se cambia: ya no se puede elegir otra. */
  empresa?: string
  centros: CentroResumen[]
  /** Recibe el nombre del lugar. */
  alGuardar: (nombre: string) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Alta y cambio de un pedido recurrente (RF-POR-10). Sin montos. */
export function FormularioPedido({ cliente, pedido, empresas, empresa, centros, alGuardar, alCancelar, disparador }: Props) {
  const id = useId()
  const idPedido = useRef(pedido?.id ?? '')
  const cargar = useCallback(async () => (await listarProductos(cliente)).filter((p) => p.categoria === 'huevo'), [cliente])
  const { datos: catalogo, error: sinCatalogo, recargar } = useCarga(cargar)

  const [organizacion, setOrganizacion] = useState(pedido?.organizacion_id ?? (empresas.length === 1 ? empresas[0]!.id : ''))
  const [nombre, setNombre] = useState(pedido?.nombre ?? '')
  const [elegidos, setElegidos] = useState<string[]>(pedido?.lineas.map((l) => l.producto_id) ?? [])
  const [cantidades, setCantidades] = useState<Record<string, string>>(() => Object.fromEntries((pedido?.lineas ?? []).map((l) => [l.producto_id, String(l.cantidad)])))
  const [frecuencia, setFrecuencia] = useState<FrecuenciaPedido>(pedido?.frecuencia ?? 'semanal')
  const [dias, setDias] = useState<string[]>(pedido?.dias.map(String) ?? [])
  const [inicio, setInicio] = useState(pedido?.inicio ?? fechaHoyMexico())
  const [fin, setFin] = useState(pedido?.fin ?? '')
  const [centroId, setCentroId] = useState(pedido?.centro_id ?? '')
  const [lugar, setLugar] = useState(pedido?.lugar_entrega ?? '')
  const [indicaciones, setIndicaciones] = useState(pedido?.indicaciones ?? '')
  const [estado, setEstado] = useState<EstadoPedido>(pedido?.estado ?? 'activo')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const deCampo = (campo: string) => (errores[campo] ? [errores[campo]] : [])

  // Los que ya no se ofrecen siguen si el pedido los trae.
  const productos = [
    ...(catalogo ?? []).filter((p) => p.activo || elegidos.includes(p.id)),
    ...(pedido?.lineas ?? []).filter((l) => !catalogo?.some((p) => p.id === l.producto_id)).map((l) => ({ id: l.producto_id, nombre: l.nombre, unidad: l.unidad })),
  ]
  const suyos = productos.filter((p) => elegidos.includes(p.id))
  const conDias = frecuencia !== 'mensual'

  function preparar(formulario: HTMLFormElement) {
    // En el orden de la pantalla: el foco va al primero con error.
    const mal: [campo: string, mensaje: string][] = []
    if (organizacion === '') mal.push(['empresa', 'Elige la empresa.'])
    if (nombre.trim() === '') mal.push(['nombre', 'Escribe el nombre del lugar que recibe.'])
    if (suyos.length === 0) mal.push(['productos', 'Elige al menos un producto.'])
    else if (suyos.length > MAXIMO_PRODUCTOS) mal.push(['productos', `Caben hasta ${MAXIMO_PRODUCTOS} productos.`])
    const lineas = suyos.map((p) => {
      const cantidad = aNumero(cantidades[p.id] ?? '') ?? 0
      if (!(cantidad > 0 && cantidad <= MAXIMA_CANTIDAD) || !conDosDecimales(cantidad)) mal.push([`cantidad-${p.id}`, 'Escribe cuánto va en cada entrega, con un número mayor que cero.'])
      return { producto_id: p.id, cantidad }
    })
    if (conDias && dias.length === 0) mal.push(['dias', 'Elige al menos un día.'])
    if (inicio === '' || fechaMal(formulario, 'inicio')) mal.push(['inicio', 'Escribe la fecha completa.'])
    if (fechaMal(formulario, 'fin')) mal.push(['fin', 'Escribe la fecha completa o bórrala. No puede ser antes de que empiece.'])
    if (lugar.trim() === '') mal.push(['lugar', 'Escribe a dónde se lleva.'])
    setErrores(Object.fromEntries(mal))
    if (mal[0]) {
      document.getElementById(`${id}-${mal[0][0]}`)?.focus()
      return null
    }
    return async () => {
      await guardarPedido(
        cliente,
        idPedido,
        {
          organizacion_id: organizacion,
          nombre: nombre.trim(),
          centro_id: centroId || null,
          frecuencia,
          dias: conDias ? dias.map(Number) : [],
          inicio,
          fin: fin || null,
          estado,
          lugar_entrega: textoONulo(lugar),
          indicaciones: textoONulo(indicaciones),
          lineas,
        },
        !pedido,
      )
      alGuardar(nombre.trim())
    }
  }

  return (
    <MarcoFormulario
      titulo={pedido ? `Cambiar el pedido de ${pedido.nombre}` : 'Nuevo pedido'}
      textoGuardar={pedido ? 'Guardar cambios' : 'Guardar pedido'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      {pedido ? (
        <p className="text-lg leading-snug">{`Pedido ${pedido.folio}, de ${empresa ?? 'la empresa'}.`}</p>
      ) : (
        <CampoOpciones
          id={`${id}-empresa`}
          etiqueta="Empresa"
          obligatorio
          value={organizacion}
          onChange={(e) => setOrganizacion(e.target.value)}
          ayuda={empresas.length === 0 ? 'Aún no hay empresas activas. Agrégala primero en Clientes.' : 'Ya no se podrá cambiar.'}
          errores={deCampo('empresa')}
        >
          <option value="">Elige una empresa</option>
          {empresas.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </CampoOpciones>
      )}
      <CampoTexto
        id={`${id}-nombre`}
        etiqueta="Lugar que recibe"
        obligatorio
        tamano="normal"
        maxLength={200}
        autoComplete="off"
        valor={nombre}
        onCambio={setNombre}
        ayuda="Así lo leen el cliente y el centro. El centro no ve el nombre de la empresa."
        errores={deCampo('nombre')}
      />
      {sinCatalogo ? (
        <ErrorCarga mensaje={sinCatalogo} alReintentar={recargar} />
      ) : !catalogo ? (
        <Cargando texto="Cargando productos…" />
      ) : productos.length === 0 ? (
        <Aviso tipo="atencion" titulo="No hay huevo en el catálogo">
          Primero agrega el producto en Clientes, Catálogo, con la categoría Huevo.
        </Aviso>
      ) : null}
      {productos.length > 0 ? (
        <CampoEleccion
          id={`${id}-productos`}
          etiqueta="Productos"
          obligatorio
          modo="varias"
          opciones={productos.map((p) => ({ valor: p.id, etiqueta: p.nombre }))}
          valor={elegidos}
          onCambio={(v) => setElegidos(v as string[])}
          errores={deCampo('productos')}
        />
      ) : null}
      {suyos.map((p) => (
        <CampoNumero
          key={p.id}
          id={`${id}-cantidad-${p.id}`}
          etiqueta={`${p.nombre} en cada entrega`}
          obligatorio
          decimal
          unidad={p.unidad}
          max={MAXIMA_CANTIDAD}
          valor={cantidades[p.id] ?? ''}
          onCambio={(v) => setCantidades((antes) => ({ ...antes, [p.id]: v }))}
          errores={deCampo(`cantidad-${p.id}`)}
        />
      ))}
      <CampoEleccion
        id={`${id}-frecuencia`}
        etiqueta="¿Cada cuándo?"
        obligatorio
        modo="una"
        opciones={Object.entries(NOMBRE_FRECUENCIA).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
        valor={frecuencia}
        onCambio={(v) => setFrecuencia(v as FrecuenciaPedido)}
      />
      {conDias ? (
        <CampoEleccion
          id={`${id}-dias`}
          etiqueta="¿Qué días?"
          obligatorio
          modo="varias"
          enLinea
          opciones={DIAS_PEDIDO.map((d, i) => ({ valor: String(i + 1), etiqueta: d.charAt(0).toUpperCase() + d.slice(1) }))}
          valor={dias}
          onCambio={(v) => setDias(v as string[])}
          errores={deCampo('dias')}
        />
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto
          id={`${id}-inicio`}
          name="inicio"
          etiqueta="Empieza"
          tipo="fecha"
          obligatorio
          tamano="normal"
          min={FECHA_MINIMA}
          valor={inicio}
          onCambio={setInicio}
          ayuda={conDias ? (frecuencia === 'quincenal' ? 'Las dos semanas se cuentan desde la semana de esta fecha.' : undefined) : inicio ? `${frecuenciaEnPalabras({ frecuencia, dias: [], inicio })}.` : undefined}
          errores={deCampo('inicio')}
        />
        <CampoTexto
          id={`${id}-fin`}
          name="fin"
          etiqueta="Termina"
          tipo="fecha"
          tamano="normal"
          min={inicio || FECHA_MINIMA}
          valor={fin}
          onCambio={setFin}
          errores={deCampo('fin')}
        />
        <CampoOpciones id={`${id}-centro`} etiqueta="Centro que entrega" value={centroId} onChange={(e) => setCentroId(e.target.value)} ayuda="Su logística registra las entregas.">
          <option value="">Ninguno, lo lleva Comercial</option>
          {centros
            .filter((c) => c.activo || c.id === pedido?.centro_id)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {nombreCentro(c.nombre)}
              </option>
            ))}
        </CampoOpciones>
        <CampoTexto id={`${id}-lugar`} etiqueta="Lugar de entrega" obligatorio tamano="normal" maxLength={200} valor={lugar} onCambio={setLugar} errores={deCampo('lugar')} />
      </div>
      <CampoTexto
        id={`${id}-indicaciones`}
        etiqueta="Indicaciones"
        tipo="multilinea"
        tamano="normal"
        maxLength={500}
        valor={indicaciones}
        onCambio={setIndicaciones}
        ayuda="Las leen el cliente y el centro. Sin montos."
      />
      {pedido ? (
        <CampoEleccion
          id={`${id}-situacion`}
          etiqueta="¿Cómo sigue el pedido?"
          obligatorio
          modo="una"
          opciones={[...ESTADOS]}
          valor={estado}
          onCambio={(v) => setEstado(v as EstadoPedido)}
        />
      ) : null}
    </MarcoFormulario>
  )
}
