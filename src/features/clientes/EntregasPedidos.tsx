import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { FotoEvidencia } from '../../components/FotoEvidencia'
import { Seccion } from '../../components/Seccion'
import { SeccionPlegada } from '../../components/SeccionPlegada'
import { BUCKET_PORTAL } from '../../lib/dominio/casos'
import { fechaLarga } from '../../lib/dominio/fechas'
import { lugarEnPalabras, resumenLineas } from '../../lib/dominio/pedidos'
import { cantidadConUnidad } from '../../lib/dominio/solicitudes'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { AvisosGuardado } from '../admin/Avisos'
import { DIAS_ADELANTE, DIAS_ATRAS, claveEntrega, opcionesDeEntrega, type Entrega } from './datosPedidos'
import { DatosPedidoLeidos } from './DatosPedidoLeidos'
import { RegistrarEntrega } from './RegistrarEntrega'

interface Props {
  cliente: SupabaseClient
  /** De la más antigua a la más nueva (`cargarEntregas`). */
  entregas: Entrega[]
  puedeRegistrar: boolean
  /** Se guardó un cambio: hay que volver a leer. */
  alCambiar: () => void
  /** Lo demás de la pantalla. Se esconde, sin perderse, mientras se registra una entrega. */
  children?: ReactNode
}

/** Las entregas de los pedidos: atrasadas, de hoy, próximas y ya resueltas. La usan el Mando y Centros. */
export function EntregasPedidos({ cliente, entregas, puedeRegistrar, alCambiar, children }: Props) {
  const hoy = fechaHoyMexico()
  /** Una a la vez: un solo botón amarillo. */
  const [abierta, setAbierta] = useState<string | null>(null)
  const [registrando, setRegistrando] = useState<Entrega | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const disparador = useRef<HTMLElement | null>(null)
  // Al terminar, el renglón cambia de lugar: el foco sube a donde dice qué pasó.
  const arriba = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (exito) arriba.current?.focus()
  }, [exito])

  const fila = (e: Entrega) => {
    const clave = claveEntrega(e)
    return (
      <FilaLista
        key={clave}
        titulo={e.nombre}
        detalle={`${e.estado === 'cancelada' ? 'Cancelada, era el ' : e.estado === 'entregada' ? 'Entregada el ' : ''}${fechaLarga(e.fecha_efectiva)}`}
        masDetalle={e.estado === 'cancelada' ? null : resumenLineas(e.lineas)}
        abierta={abierta === clave}
        alTocar={() => {
          setExito(null)
          setAbierta(abierta === clave ? null : clave)
        }}
      >
        {abierta === clave ? (
          <Detalle
            entrega={e}
            textoBoton={!puedeRegistrar || opcionesDeEntrega(e, hoy).length === 0 ? null : e.estado === 'entregada' ? 'Corregir' : e.estado === 'cancelada' ? 'Volver a programar' : 'Registrar o cambiar'}
            alRegistrar={(boton) => {
              disparador.current = boton
              setExito(null)
              setRegistrando(e)
            }}
          />
        ) : null}
      </FilaLista>
    )
  }

  const porHacer = entregas.filter((e) => e.estado === 'programada')
  const resueltas = entregas.filter((e) => e.estado !== 'programada').reverse()
  const grupos: [titulo: string, suyas: Entrega[]][] = [
    ['Atrasadas', porHacer.filter((e) => e.fecha_efectiva < hoy)],
    ['Hoy', porHacer.filter((e) => e.fecha_efectiva === hoy)],
    ['Próximas entregas', porHacer.filter((e) => e.fecha_efectiva > hoy)],
  ]

  return (
    <>
      {registrando ? (
        <RegistrarEntrega
          cliente={cliente}
          entrega={registrando}
          alTerminar={(texto) => {
            setRegistrando(null)
            setAbierta(null)
            setExito(texto)
            alCambiar()
          }}
          alCancelar={() => setRegistrando(null)}
          disparador={disparador}
        />
      ) : null}
      <div hidden={registrando !== null}>
        <div className="flex flex-col gap-6">
          <div ref={arriba} tabIndex={-1} className="scroll-mt-20 focus:outline-none empty:absolute">
            <AvisosGuardado error={null} exito={exito} />
          </div>
          {porHacer.length === 0 ? (
            <EstadoVacio nota="No hay entregas por hacer" detalle={`Aquí verás las atrasadas, las de hoy y las de los próximos ${DIAS_ADELANTE} días.`} />
          ) : null}
          {grupos.map(([titulo, suyas]) =>
            suyas.length > 0 ? (
              <Seccion key={titulo} titulo={`${titulo} (${suyas.length})`}>
                <ListaFilas>{suyas.map(fila)}</ListaFilas>
              </Seccion>
            ) : null,
          )}
          {children}
          {resueltas.length > 0 ? (
            <SeccionPlegada titulo={`Entregadas y canceladas (${resueltas.length})`} detalle={`De los últimos ${DIAS_ATRAS} días`}>
              <ListaFilas>{resueltas.map(fila)}</ListaFilas>
            </SeccionPlegada>
          ) : null}
        </div>
      </div>
    </>
  )
}

function Detalle({ entrega: e, textoBoton, alRegistrar }: { entrega: Entrega; textoBoton: string | null; alRegistrar: (boton: HTMLElement) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <DatosPedidoLeidos
        datos={[
          ...(e.estado === 'cancelada' ? [] : e.lineas.map((l): [string, string] => [l.nombre, cantidadConUnidad(l.cantidad, l.unidad)])),
          ['Lugar de entrega', e.lugar_entrega],
          ['Indicaciones', e.indicaciones],
          ['Fecha del plan', e.fecha === e.fecha_efectiva ? null : fechaLarga(e.fecha)],
          ['De dónde viene', e.origenes.map((o) => `${o.productor}: ${lugarEnPalabras(o)}`).join('\n')],
          ['Nota para el cliente', e.nota_cliente],
          ['Nota interna', e.nota_interna],
          ['Pedido', e.folio],
        ]}
      />
      {e.fotos.map((ruta, i) => (
        <FotoEvidencia key={ruta} ruta={ruta} bucket={BUCKET_PORTAL} alt={`Foto ${i + 1} de la entrega`} cargar />
      ))}
      {textoBoton ? (
        <Boton className="self-start" variante={e.estado === 'programada' ? 'primario' : 'secundario'} onClick={(ev) => alRegistrar(ev.currentTarget)}>
          {textoBoton}
        </Boton>
      ) : null}
    </div>
  )
}
