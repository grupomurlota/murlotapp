import { useCallback, useRef, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoNumero } from '../../components/CampoNumero'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { CATEGORIAS_CATALOGO, codigoError, conDosDecimales, guardarConFolio, type CategoriaCatalogo } from '../../lib/dominio/solicitudes'
import { aNumero } from '../../lib/routines/calcular'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { nuevoId } from '../centros/captura/logica'
import { fechaMal } from '../clientes/datosClientes'
import { usePortal, useRevisarPortal, type OrganizacionPortal } from './contextoPortal'
import { textoProveedor, type ProductoPortal } from './datosSolicitudes'
import { ErrorPedido } from './ErrorPedido'
import type { GranjaPortal } from './tiposPortal'
import { mensajePortal, pedirPortal, usePedidoPortal } from './usePedidoPortal'

/** Con menos, se encuentran de un vistazo. */
const MINIMO_PARA_BUSCAR = 10
const MAXIMO_PRODUCTOS = 30
const MAXIMA_CANTIDAD = 1_000_000
const SIN_GRANJA = 'ninguna'
const simple = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

interface Elegido {
  nombre: string
  /** Lo que escribió la persona, tal cual. */
  cantidad: string
}

/** Portal → Solicitudes → Nueva (RF-POR-06): productos con su cantidad, para cuándo y a dónde. */
export function NuevaSolicitud() {
  const { organizacion } = usePortal()
  return <Formulario key={organizacion.id} organizacion={organizacion} />
}

function Formulario({ organizacion }: { organizacion: OrganizacionPortal }) {
  const { cliente } = useSesion()
  const revisar = useRevisarPortal()
  const navegar = useNavigate()
  const pedir = useCallback(
    async (c: SupabaseClient) => {
      const [catalogo, granjas] = await Promise.all([
        pedirPortal<ProductoPortal[]>(c, 'portal_catalogo', { p_org: organizacion.id }),
        pedirPortal<GranjaPortal[]>(c, 'portal_mi_granja', { p_org: organizacion.id }),
      ])
      return { catalogo, granjas }
    },
    [organizacion.id],
  )
  const pedido = usePedidoPortal(pedir)
  const { datos, recargar } = pedido

  const [elegidos, setElegidos] = useState<Record<string, Elegido>>({})
  const [busca, setBusca] = useState('')
  const [granjaElegida, setGranjaElegida] = useState<string | null>(null)
  const [fecha, setFecha] = useState('')
  const [lugar, setLugar] = useState('')
  const [notas, setNotas] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [tocado, setTocado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useRef('')
  /** Lo que se mandó sin saber si llegó. */
  const sinRespuesta = useRef<string | null>(null)
  useSinGuardar(tocado)

  if (!datos) return pedido.error ? <ErrorPedido que="los productos" pedido={pedido} /> : <Cargando />
  const { catalogo, granjas } = datos
  if (catalogo.length === 0) {
    return <EstadoVacio nota="Todavía no hay productos para solicitar" detalle="Cuando los publiquemos, podrá elegirlos aquí." />
  }

  // Con una sola granja ya va elegida.
  const granja = granjaElegida ?? (granjas.length === 1 ? granjas[0]!.id : null)
  const pedidos = catalogo.filter((p) => elegidos[p.id])
  // Se apagaron en el catálogo mientras llenaba la solicitud.
  const yaNo = Object.keys(elegidos).filter((x) => !catalogo.some((p) => p.id === x))
  const visibles = catalogo.filter((p) => elegidos[p.id] || simple(p.nombre).includes(simple(busca)))
  const deCampo = (campo: string) => (errores[campo] ? [errores[campo]] : [])

  const marcar = (p: ProductoPortal, si: boolean) =>
    setElegidos(({ [p.id]: _antes, ...demas }) => (si ? { ...demas, [p.id]: { nombre: p.nombre, cantidad: '' } } : demas))

  /** Señala lo que falta y lleva el foco al primero. Regresa lo que se manda, o nulo. */
  function preparar(formulario: HTMLFormElement) {
    const mal: [campo: string, mensaje: string][] = []
    // Si la búsqueda no encontró nada, no hay casillas: el foco va a buscar.
    const primera = visibles[0] ? `producto-${visibles[0].id}` : 'buscar'
    if (pedidos.length === 0) mal.push([primera, 'Elija al menos un producto.'])
    else if (!pedidos.some((p) => p.vende_murlota)) mal.push([primera, 'Elija también al menos un producto que venda Murlota.'])
    else if (pedidos.length > MAXIMO_PRODUCTOS) mal.push([primera, `Caben hasta ${MAXIMO_PRODUCTOS} productos por solicitud.`])
    const sinProductos = mal[0]?.[1]
    const lineas = pedidos.map((p) => {
      const cantidad = aNumero(elegidos[p.id]!.cantidad)
      if (!cantidad || cantidad < 0 || cantidad > MAXIMA_CANTIDAD || !conDosDecimales(cantidad)) {
        mal.push([`cantidad-${p.id}`, 'Escriba cuánto necesita, con un número mayor que cero.'])
      }
      return { producto_id: p.id, cantidad }
    })
    if (granjas.length > 0 && !granja) mal.push(['granja', 'Elija para qué granja es.'])
    if (fechaMal(formulario, 'fecha')) mal.push(['fecha', 'Escriba la fecha completa o bórrela. No puede ser antes de hoy.'])
    setErrores({ ...Object.fromEntries(mal), ...(sinProductos ? { productos: sinProductos } : {}) })
    if (mal[0]) {
      document.getElementById(mal[0][0])?.focus()
      return null
    }
    return {
      organizacion_id: organizacion.id,
      granja_id: granja === SIN_GRANJA ? null : granja,
      fecha_deseada: fecha || null,
      lugar_entrega: lugar.trim() || null,
      notas: notas.trim() || null,
      lineas,
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setError(null)
    const solicitud = preparar(evento.currentTarget)
    if (!solicitud || !cliente) return
    const firma = JSON.stringify(solicitud)
    const abrir = (aviso: string) => navegar(`/portal/solicitudes/${id.current}`, { replace: true, state: { aviso } })
    setEnviando(true)
    try {
      if (sinRespuesta.current && sinRespuesta.current !== firma) {
        // El envío anterior no contestó y después cambió algo: si sí llegó, lo nuevo no se guardaría.
        const anterior = await pedirPortal<{ folio: string }>(cliente, 'portal_solicitud', { p_id: id.current }).catch((e: unknown) => {
          if (codigoError(e) === '42501') return null
          throw e
        })
        if (anterior) {
          void abrir('Su primer envío sí llegó, sin sus últimos cambios. Si algo no es correcto, cancele esta solicitud y haga otra.')
          return
        }
      }
      sinRespuesta.current = firma
      const { folio } = await guardarConFolio(id, nuevoId, (nuevo) =>
        pedirPortal<{ folio: string }>(cliente, 'portal_crear_solicitud', { p: { id: nuevo, ...solicitud } }),
      ).catch((e: unknown) => {
        // Con código, la base contestó que no la guardó.
        if (codigoError(e)) sinRespuesta.current = null
        throw e
      })
      void abrir(`Recibimos su solicitud. Su folio es ${folio}. Le respondemos en horario de oficina.`)
    } catch (e) {
      const codigo = codigoError(e)
      if (codigo === '42501') void revisar()
      // Pudo cambiar el catálogo.
      if (codigo === '22023') recargar()
      setError(mensajePortal(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form noValidate aria-label="Nueva solicitud" onSubmit={(e) => void enviar(e)} onChange={() => setTocado(true)} className="flex flex-col gap-6">
      <ErrorPedido que="los productos" pedido={pedido} />
      <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-5">
          <p className="text-lg leading-snug">Marque lo que necesita y escriba cuánto.</p>
          {catalogo.length >= MINIMO_PARA_BUSCAR ? (
            <CampoTexto id="buscar" etiqueta="Buscar un producto" tipo="busqueda" obligatorio valor={busca} onCambio={setBusca} autoComplete="off" />
          ) : null}
          {visibles.length === 0 ? <p className="text-lg">Ningún producto coincide con lo que busca.</p> : null}
          {(Object.keys(CATEGORIAS_CATALOGO) as CategoriaCatalogo[]).map((categoria) => {
            const suyos = visibles.filter((p) => p.categoria === categoria)
            return suyos.length > 0 ? (
              <Seccion key={categoria} titulo={CATEGORIAS_CATALOGO[categoria]}>
                <ul role="list">
                  {suyos.map((p) => (
                    <li key={p.id} className="border-t-2 border-linea py-1.5 first:border-t-0">
                      <label className="flex min-h-14 cursor-pointer items-center gap-2.5 text-lg leading-snug font-bold">
                        <input
                          id={`producto-${p.id}`}
                          type="checkbox"
                          className="size-7 shrink-0 accent-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta"
                          checked={elegidos[p.id] !== undefined}
                          onChange={(e) => marcar(p, e.target.checked)}
                          aria-describedby={p.vende_murlota ? undefined : `proveedor-${p.id}`}
                        />
                        <span className="min-w-0 wrap-anywhere">{p.nombre}</span>
                      </label>
                      {p.vende_murlota ? null : (
                        <p id={`proveedor-${p.id}`} className="pb-1.5 pl-9.5 text-base leading-snug text-tinta-2 wrap-anywhere">
                          {textoProveedor(p.proveedor_recomendado)}
                        </p>
                      )}
                      {elegidos[p.id] ? (
                        <div className="pb-3">
                          <CampoNumero
                            id={`cantidad-${p.id}`}
                            etiqueta={`Cantidad de ${p.nombre}`}
                            obligatorio
                            decimal
                            unidad={p.unidad}
                            max={MAXIMA_CANTIDAD}
                            valor={elegidos[p.id]!.cantidad}
                            onCambio={(cantidad) => setElegidos((antes) => ({ ...antes, [p.id]: { nombre: p.nombre, cantidad } }))}
                            errores={deCampo(`cantidad-${p.id}`)}
                          />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Seccion>
            ) : null
          })}
        </div>

        <Seccion titulo="Entrega">
          <div className="flex flex-col gap-5">
            {granjas.length > 0 ? (
              <CampoEleccion
                id="granja"
                etiqueta="¿Para qué granja es?"
                obligatorio
                modo="una"
                opciones={[...granjas.map((g) => ({ valor: g.id, etiqueta: g.nombre })), { valor: SIN_GRANJA, etiqueta: 'Ninguna de mis granjas' }]}
                valor={granja}
                onCambio={(v) => setGranjaElegida(String(v))}
                errores={deCampo('granja')}
              />
            ) : null}
            <CampoTexto
              id="fecha"
              name="fecha"
              etiqueta="¿Para cuándo la quiere?"
              tipo="fecha"
              min={fechaHoyMexico()}
              valor={fecha}
              onCambio={setFecha}
              ayuda="La fecha de entrega se la confirmamos después."
              errores={deCampo('fecha')}
            />
            <CampoTexto id="lugar" etiqueta="¿Dónde se entrega?" valor={lugar} onCambio={setLugar} maxLength={200} />
            <CampoTexto id="notas" etiqueta="¿Algo más que debamos saber?" tipo="multilinea" valor={notas} onCambio={setNotas} maxLength={2000} />
          </div>
        </Seccion>
      </fieldset>

      {yaNo.length > 0 ? (
        <Aviso tipo="atencion" titulo={`Ya no está disponible: ${yaNo.map((x) => elegidos[x]!.nombre).join(', ')}`}>
          No irá en su solicitud. Lo demás sigue igual.
        </Aviso>
      ) : null}
      <div role="alert" className="empty:absolute">
        {errores.productos ? (
          <Aviso tipo="error" anunciar={false} titulo={errores.productos} />
        ) : error ? (
          <Aviso tipo="error" anunciar={false} titulo={error}>
            Lo que escribió sigue aquí.
          </Aviso>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <p role="status" className="text-lg">
          {pedidos.length === 0 ? 'Todavía no elige productos.' : plural(pedidos.length, 'producto elegido', 'productos elegidos')}
        </p>
        <Boton type="submit" tamano="captura" ancho ocupado={enviando} textoOcupado="Enviando…">
          Enviar solicitud
        </Boton>
      </div>
    </form>
  )
}
