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
import type { PayloadEntrega } from '../../lib/offline/db'
import { fotosDeEntrega, type EntregaLocal } from '../../lib/offline/entregasCentro'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { AvisosGuardado } from '../admin/Avisos'
import type { FotoNueva } from '../casos/enviar'
import { DIAS_ADELANTE, DIAS_ATRAS, claveEntrega, opcionesDeEntrega, type CambioEntrega, type Entrega } from './datosPedidos'
import { DatosPedidoLeidos } from './DatosPedidoLeidos'
import { EntregaSinEnviar, EstadoEnvioEntrega } from './EntregaSinEnviar'
import { RegistrarEntrega, type Previo } from './RegistrarEntrega'

interface Props {
  cliente: SupabaseClient
  /** De la más antigua a la más nueva. En Centros, con lo que falta por enviar. */
  entregas: EntregaLocal[]
  puedeRegistrar: boolean
  /** Guarda lo registrado: el Mando, directo en la base; Centros, en el celular. */
  guardar: (entrega: Entrega, cambio: CambioEntrega, nuevas: FotoNueva[]) => Promise<void>
  /** Se agrega a lo que se dice al guardar, mientras esa entrega espera a enviarse. */
  notaExito?: string
  /** Se guardó un cambio, o la base lo rechazó porque ya no estaba así: hay que volver a leer. */
  alCambiar?: () => void
  /** Lo demás de la pantalla. Se esconde, sin perderse, mientras se registra una entrega. */
  children?: ReactNode
}

/**
 * Con qué se abre el formulario. Lo que espera señal se corrige desde como estaba la entrega; lo rechazado, desde como
 * está ahora en la base, con lo escrito y las fotos que alguien más haya puesto mientras tanto.
 */
async function paraRegistrar({ envio, ...enLaBase }: EntregaLocal): Promise<{ entrega: Entrega; previo?: Previo }> {
  if (!envio) return { entrega: enLaBase }
  const suyo = envio.payload as PayloadEntrega
  const entrega = envio.estado === 'error' ? enLaBase : suyo.entrega
  const fotos = entrega.fotos.filter((f) => suyo.p.fotos.includes(f) || !suyo.entrega.fotos.includes(f))
  // Si el envío sí llegó y se perdió la respuesta, la foto del celular ya está en la base: no se agrega otra vez.
  const nuevas = (await fotosDeEntrega(envio)).filter(({ id }) => !fotos.some((ruta) => ruta.endsWith(`/${id}.jpg`)))
  return { entrega, previo: { p: { ...suyo.p, fotos }, fotos: nuevas } }
}

/** Las entregas de los pedidos: atrasadas, de hoy, próximas y ya resueltas. La usan el Mando y Centros. */
export function EntregasPedidos({ cliente, entregas, puedeRegistrar, guardar, notaExito, alCambiar, children }: Props) {
  const hoy = fechaHoyMexico()
  /** Una a la vez: un solo botón amarillo. */
  const [abierta, setAbierta] = useState<string | null>(null)
  const [registrando, setRegistrando] = useState<{ entrega: Entrega; previo?: Previo } | null>(null)
  /** Lo que se dijo al guardar y de qué entrega. */
  const [exito, setExito] = useState<{ texto: string; clave: string } | null>(null)
  const [conNota, setConNota] = useState(false)
  // Ya hubo señal: si se vuelve a ir, la nota no regresa.
  if (conNota && !notaExito) setConNota(false)
  const enEspera = entregas.some((e) => e.envio && e.envio.estado !== 'error' && claveEntrega(e) === exito?.clave)
  const [error, setError] = useState<string | null>(null)
  const disparador = useRef<HTMLElement | null>(null)
  // Al terminar, el renglón cambia de lugar: el foco sube a donde dice qué pasó.
  const arriba = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (exito) arriba.current?.focus()
  }, [exito])

  const abrir = (e: EntregaLocal, boton: HTMLElement) => {
    disparador.current = boton
    setExito(null)
    setError(null)
    paraRegistrar(e).then(setRegistrando, () => setError('No pudimos leer lo guardado en tu celular. Cierra la app y vuelve a abrirla.'))
  }

  const fila = (e: EntregaLocal) => {
    const clave = claveEntrega(e)
    const conError = e.envio?.estado === 'error'
    const puede = puedeRegistrar && ((e.envio && !conError) || opcionesDeEntrega(e).length > 0)
    return (
      <FilaLista
        key={clave}
        titulo={e.nombre}
        detalle={`${e.estado === 'cancelada' ? 'Cancelada, era el ' : e.estado === 'entregada' ? 'Entregada el ' : ''}${fechaLarga(e.fecha_efectiva)}`}
        masDetalle={
          <>
            {e.estado === 'cancelada' ? null : <span className="block">{resumenLineas(e.lineas)}</span>}
            {e.envio ? <EstadoEnvioEntrega envio={e.envio} /> : null}
          </>
        }
        abierta={abierta === clave}
        alTocar={() => {
          setExito(null)
          setAbierta(abierta === clave ? null : clave)
        }}
      >
        {abierta === clave ? (
          <div className="flex flex-col gap-4">
            {e.envio ? (
              <EntregaSinEnviar
                envio={e.envio}
                corregir={
                  puede ? (
                    <Boton tamano="captura" ancho onClick={(ev) => abrir(e, ev.currentTarget)}>
                      Corregir y enviar
                    </Boton>
                  ) : null
                }
              />
            ) : null}
            <Detalle
              entrega={e}
              textoBoton={!puede || conError ? null : e.envio || e.estado === 'entregada' ? 'Corregir' : e.estado === 'cancelada' ? 'Volver a programar' : 'Registrar o cambiar'}
              alRegistrar={(boton) => abrir(e, boton)}
            />
          </div>
        ) : null}
      </FilaLista>
    )
  }

  // Lo que no ha llegado al servidor va primero, y antes lo que tiene error: necesita que alguien haga algo.
  const sinEnviar = entregas.filter((e) => e.envio).sort((a, b) => Number(b.envio?.estado === 'error') - Number(a.envio?.estado === 'error'))
  const porHacer = entregas.filter((e) => !e.envio && e.estado === 'programada')
  const resueltas = entregas.filter((e) => !e.envio && e.estado !== 'programada').reverse()
  const grupos: [titulo: string, suyas: EntregaLocal[]][] = [
    ['Sin enviar', sinEnviar],
    ['Atrasadas', porHacer.filter((e) => e.fecha_efectiva < hoy)],
    ['Hoy', porHacer.filter((e) => e.fecha_efectiva === hoy)],
    ['Próximas entregas', porHacer.filter((e) => e.fecha_efectiva > hoy)],
  ]

  return (
    <>
      {registrando ? (
        <RegistrarEntrega
          cliente={cliente}
          entrega={registrando.entrega}
          previo={registrando.previo}
          guardar={(cambio, nuevas) =>
            guardar(registrando.entrega, cambio, nuevas).catch((e: unknown) => {
              if ((e as { code?: string } | null)?.code === '22023') alCambiar?.()
              throw e
            })
          }
          alTerminar={(texto) => {
            setRegistrando(null)
            setAbierta(null)
            setExito({ texto, clave: claveEntrega(registrando.entrega) })
            setConNota(notaExito !== undefined)
            alCambiar?.()
          }}
          alCancelar={() => setRegistrando(null)}
          disparador={disparador}
        />
      ) : null}
      <div hidden={registrando !== null}>
        <div className="flex flex-col gap-6">
          <div ref={arriba} tabIndex={-1} className="scroll-mt-20 focus:outline-none empty:absolute">
            <AvisosGuardado error={error} exito={exito && (conNota && enEspera ? `${exito.texto} ${notaExito}` : exito.texto)} />
          </div>
          {porHacer.length + sinEnviar.length === 0 ? (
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
