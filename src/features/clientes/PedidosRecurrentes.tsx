import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { frecuenciaEnPalabras, resumenLineas } from '../../lib/dominio/pedidos'
import { cantidadConUnidad } from '../../lib/dominio/solicitudes'
import { nombreCentro } from '../../lib/nombreCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { useCarga } from '../admin/useCarga'
import type { Cliente } from './datosClientes'
import { nuevoId } from '../centros/captura/logica'
import { cargarEntregas, cargarPedidos, permisosPedidos, registrarEntrega, type Pedido } from './datosPedidos'
import { DatosPedidoLeidos } from './DatosPedidoLeidos'
import { EntregasPedidos } from './EntregasPedidos'
import { FormularioPedido } from './FormularioPedido'

interface Props {
  cliente: SupabaseClient
  organizaciones: readonly Cliente[]
  /** Ya se publicó el aviso de privacidad: sin él, la base no guarda pedidos. */
  hayAviso: boolean
}

/** Mando → Clientes → Pedidos (RF-POR-10): las entregas por hacer y los pedidos recurrentes de las empresas. Sin montos. */
export function PedidosRecurrentes({ cliente, organizaciones, hayAviso }: Props) {
  const { membresias, centros } = useSesion()
  const permisos = permisosPedidos(membresias)
  const puedeEditar = permisos.editar && hayAviso
  const cargar = useCallback(async () => {
    const [pedidos, entregas] = await Promise.all([cargarPedidos(cliente), cargarEntregas(cliente, null)])
    return { pedidos, entregas }
  }, [cliente])
  const { datos, error, recargar } = useCarga(cargar)
  /** El que se edita, o uno nuevo. Uno a la vez: nada escrito se pierde. */
  const [modo, setModo] = useState<'nuevo' | Pedido | null>(null)
  const [abierto, setAbierto] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const disparador = useRef<HTMLElement | null>(null)
  const arriba = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (exito) arriba.current?.focus()
  }, [exito])

  if (!datos) return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando pedidos…" />
  const { pedidos, entregas } = datos

  const abrir = (nuevo: typeof modo, boton: HTMLElement) => {
    disparador.current = boton
    setExito(null)
    setModo(nuevo)
  }
  const nombreDe = (id: string) => organizaciones.find((o) => o.id === id)?.nombre ?? 'Cliente'
  const centroDe = (id: string | null) => {
    if (!id) return 'Lo lleva Comercial'
    const centro = centros.find((c) => c.id === id)
    return centro ? nombreCentro(centro.nombre) : 'Otro centro'
  }

  const fila = (p: Pedido) => (
    <FilaLista
      key={p.id}
      titulo={p.nombre}
      detalle={nombreDe(p.organizacion_id)}
      masDetalle={
        <>
          <span className="block">{`${frecuenciaEnPalabras(p)}. ${resumenLineas(p.lineas)}`}</span>
          {p.estado === 'pausado' ? <Insignia estado="pendiente" texto="En pausa" /> : null}
        </>
      }
      abierta={abierto === p.id}
      alTocar={() => setAbierto(abierto === p.id ? null : p.id)}
    >
      <div className="flex flex-col gap-4">
        <DatosPedidoLeidos
          datos={[
            ...p.lineas.map((l): [string, string] => [l.nombre, cantidadConUnidad(l.cantidad, l.unidad)]),
            ['Lo entrega', centroDe(p.centro_id)],
            ['Lugar de entrega', p.lugar_entrega],
            ['Indicaciones', p.indicaciones],
            ['Empieza', fechaConAnio(p.inicio)],
            ['Termina', p.fin && fechaConAnio(p.fin)],
            ['Pedido', p.folio],
          ]}
        />
        {puedeEditar && p.estado !== 'terminado' ? (
          <Boton variante="secundario" className="self-start" onClick={(e) => abrir(p, e.currentTarget)}>
            Cambiar el pedido
          </Boton>
        ) : null}
      </div>
    </FilaLista>
  )
  const vigentes = pedidos.filter((p) => p.estado !== 'terminado')
  const terminados = pedidos.filter((p) => p.estado === 'terminado')
  const agregar = puedeEditar ? (
    // Con pedidos, el botón amarillo es el de la entrega que se abra.
    <Boton variante={pedidos.length === 0 ? 'primario' : 'secundario'} onClick={(e) => abrir('nuevo', e.currentTarget)}>
      <Icono nombre="sumar" className="size-5" />
      Agregar pedido
    </Boton>
  ) : (
    <p className="text-base text-tinta-2">
      {permisos.editar ? 'Para agregar o cambiar pedidos, falta que Dirección publique el aviso de privacidad.' : 'Los pedidos los agregan y los cambian Comercial y el Administrador de la app.'}
    </p>
  )

  return (
    <div className="flex flex-col gap-6">
      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : null}
      {modo ? (
        <FormularioPedido
          cliente={cliente}
          pedido={modo === 'nuevo' ? undefined : modo}
          empresas={organizaciones.filter((o) => o.tipo === 'empresa' && o.activa)}
          empresa={modo === 'nuevo' ? undefined : nombreDe(modo.organizacion_id)}
          centros={centros}
          alGuardar={(nombre) => {
            setModo(null)
            setAbierto(null)
            setExito(`Guardamos el pedido de ${nombre}.`)
            recargar()
          }}
          alCancelar={() => setModo(null)}
          disparador={disparador}
        />
      ) : null}
      <div hidden={modo !== null}>
        <div className="flex flex-col gap-6">
          <div ref={arriba} tabIndex={-1} className="scroll-mt-20 focus:outline-none empty:absolute">
            <AvisosGuardado error={null} exito={exito} />
          </div>
          {pedidos.length === 0 ? (
            <>
              <EstadoVacio vacia nota="Aún no hay pedidos" detalle="Aquí van los que una empresa recibe cada semana, cada dos semanas o cada mes." />
              <div>{agregar}</div>
            </>
          ) : (
            <EntregasPedidos
              cliente={cliente}
              entregas={entregas}
              puedeRegistrar={permisos.registrar}
              guardar={(entrega, cambio, nuevas) => registrarEntrega(cliente, entrega.entrega_id ?? nuevoId(), entrega, cambio, nuevas)}
              alCambiar={() => {
                setExito(null)
                recargar()
              }}
            >
              <Seccion titulo={`Pedidos (${vigentes.length})`}>
                <div>{agregar}</div>
                {vigentes.length > 0 ? <ListaFilas>{vigentes.map(fila)}</ListaFilas> : null}
              </Seccion>
              {terminados.length > 0 ? (
                <SeccionPlegada titulo={`Pedidos terminados (${terminados.length})`}>
                  <ListaFilas>{terminados.map(fila)}</ListaFilas>
                </SeccionPlegada>
              ) : null}
            </EntregasPedidos>
          )}
        </div>
      </div>
    </div>
  )
}
