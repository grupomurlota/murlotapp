import { useCallback, useId, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoNumero } from '../../components/CampoNumero'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { codigoError, conDosDecimales } from '../../lib/dominio/solicitudes'
import { aNumero } from '../../lib/routines/calcular'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { ErrorCarga } from '../admin/Avisos'
import { textoONulo } from '../admin/datosCatalogos'
import { useCarga } from '../admin/useCarga'
import { CamposCliente } from './CamposCliente'
import { fechaMal, type Cliente } from './datosClientes'
import { listarProductos, noLoVende } from './datosSolicitudes'
import { datosDeQuien, faltaDeQuien, sinElegir, type DeQuien } from './deQuien'
import { MarcoFormulario } from './MarcoFormulario'
import { useRegistro, type Registrado } from './useRegistro'

// Los límites de la base y del portal.
const MAXIMO_PRODUCTOS = 30
const MAXIMA_CANTIDAD = 1_000_000

interface Props {
  cliente: SupabaseClient
  /** Solo los activos. */
  clientes: readonly Cliente[]
  alRegistrar: (solicitud: Registrado) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Una solicitud a petición del cliente que llamó, escribió o recibió una visita (RF-POR-06). Sin montos. */
export function RegistrarSolicitud({ cliente, clientes, alRegistrar, alCancelar, disparador }: Props) {
  const id = useId()
  const registrar = useRegistro(cliente, 'registrar_solicitud', 'solicitudes')
  const cargar = useCallback(async () => (await listarProductos(cliente)).filter((p) => p.activo), [cliente])
  const { datos: catalogo, error: sinCatalogo, recargar } = useCarga(cargar)
  const [deQuien, setDeQuien] = useState(() => sinElegir(clientes))
  const [elegidos, setElegidos] = useState<string[]>([])
  const [cantidades, setCantidades] = useState<Record<string, string>>({})
  const [fecha, setFecha] = useState('')
  const [lugar, setLugar] = useState('')
  const [notas, setNotas] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const deCampo = (campo: string) => (errores[campo] ? [errores[campo]] : [])

  const tipo = clientes.find((c) => c.id === deQuien.organizacion)?.tipo
  const productos = tipo ? (catalogo ?? []).filter((p) => p.visible_para.includes(tipo)) : []
  const suyos = productos.filter((p) => elegidos.includes(p.id))

  const cambiarDeQuien = (nuevo: DeQuien) => {
    // Cada tipo de cliente ve otros productos: al cambiarlo se empieza de nuevo.
    if (nuevo.organizacion !== deQuien.organizacion) {
      setElegidos([])
      setCantidades({})
    }
    setDeQuien(nuevo)
  }

  function preparar(formulario: HTMLFormElement) {
    // En el orden de la pantalla: el foco va al primero con error.
    const mal = faltaDeQuien(deQuien)
    if (suyos.length === 0) mal.push(['productos', 'Elige al menos un producto.'])
    else if (!suyos.some((p) => p.vende_murlota)) mal.push(['productos', 'Elige también al menos un producto que venda Murlota.'])
    else if (suyos.length > MAXIMO_PRODUCTOS) mal.push(['productos', `Caben hasta ${MAXIMO_PRODUCTOS} productos.`])
    const lineas = suyos.map((p) => {
      const cantidad = aNumero(cantidades[p.id] ?? '') ?? 0
      if (!(cantidad > 0 && cantidad <= MAXIMA_CANTIDAD) || !conDosDecimales(cantidad)) mal.push([`cantidad-${p.id}`, 'Escribe cuánto necesita, con un número mayor que cero.'])
      return { producto_id: p.id, cantidad }
    })
    if (fechaMal(formulario, 'fecha')) mal.push(['fecha', 'Escribe la fecha completa o bórrala. No puede ser antes de hoy.'])
    setErrores(Object.fromEntries(mal))
    if (mal[0]) {
      document.getElementById(`${id}-${mal[0][0]}`)?.focus()
      return null
    }
    const datos = { ...datosDeQuien(deQuien), fecha_deseada: fecha || null, lugar_entrega: textoONulo(lugar), notas: textoONulo(notas), lineas }
    return async () => {
      try {
        alRegistrar(await registrar(datos))
      } catch (e) {
        // Pudo cambiar el catálogo.
        if (codigoError(e) === '22023') recargar()
        throw e
      }
    }
  }

  return (
    <MarcoFormulario titulo="Registrar una solicitud" textoGuardar="Registrar la solicitud" preparar={preparar} alCancelar={alCancelar} disparador={disparador}>
      <CamposCliente id={id} cliente={cliente} clientes={clientes} valor={deQuien} onCambio={cambiarDeQuien} errores={deCampo} />
      {sinCatalogo ? (
        <ErrorCarga mensaje={sinCatalogo} alReintentar={recargar} />
      ) : !catalogo ? (
        <Cargando texto="Cargando productos…" />
      ) : tipo && productos.length === 0 ? (
        <Aviso tipo="atencion" titulo="No hay productos para este tipo de cliente">
          Se agregan en Catálogo.
        </Aviso>
      ) : null}
      {productos.length > 0 ? (
        <CampoEleccion
          id={`${id}-productos`}
          etiqueta="Productos"
          obligatorio
          modo="varias"
          opciones={productos.map((p) => ({ valor: p.id, etiqueta: p.nombre, detalle: p.vende_murlota ? undefined : noLoVende(p.proveedor_recomendado) }))}
          valor={elegidos}
          onCambio={(v) => setElegidos(v as string[])}
          errores={deCampo('productos')}
        />
      ) : null}
      {suyos.map((p) => (
        <CampoNumero
          key={p.id}
          id={`${id}-cantidad-${p.id}`}
          etiqueta={`Cantidad de ${p.nombre}`}
          obligatorio
          decimal
          unidad={p.unidad}
          max={MAXIMA_CANTIDAD}
          valor={cantidades[p.id] ?? ''}
          onCambio={(v) => setCantidades((antes) => ({ ...antes, [p.id]: v }))}
          errores={deCampo(`cantidad-${p.id}`)}
        />
      ))}
      <CampoTexto
        id={`${id}-fecha`}
        name="fecha"
        etiqueta="¿Para cuándo lo quiere?"
        tipo="fecha"
        tamano="normal"
        min={fechaHoyMexico()}
        valor={fecha}
        onCambio={setFecha}
        errores={deCampo('fecha')}
      />
      <CampoTexto id={`${id}-lugar`} etiqueta="Lugar de entrega" tamano="normal" maxLength={200} autoComplete="off" valor={lugar} onCambio={setLugar} />
      <CampoTexto
        id={`${id}-notas`}
        etiqueta="Notas del cliente"
        tipo="multilinea"
        tamano="normal"
        maxLength={2000}
        valor={notas}
        onCambio={setNotas}
        ayuda="El cliente las lee en su portal. Sin montos."
      />
    </MarcoFormulario>
  )
}
