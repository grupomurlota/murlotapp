import { useEffect, useState, type ReactNode } from 'react'
import { liveQuery } from 'dexie'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { plural } from '../../components/trenteraConteo'
import { useInstalacion } from '../../lib/instalar'
import { db } from '../../lib/offline/db'
import { leerEstadoCola, type ConteoCola } from '../../lib/offline/useEstadoCola'
import { espaciosPermitidos } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { DibujoAgregarInicio, DibujoCompartir } from '../recorrido/dibujos'

interface Props {
  /** Su botón es el amarillo de la pantalla. */
  principal?: boolean
}

/** Cómo instalar la app en este celular (RF-ACC-13). No pide sesión y sirve sin señal. Lo leen el equipo y los clientes: sin «tú» ni «usted». */
export function InstalarApp({ principal = false }: Props) {
  const { modo, instalar } = useInstalacion()
  const [ocupado, setOcupado] = useState(false)
  const [lista, setLista] = useState(false)

  if (lista) return <Aviso tipo="exito">Lista. Ya se puede abrir desde la pantalla de inicio.</Aviso>
  if (modo === 'instalada') {
    return (
      <Aviso tipo="exito" anunciar={false}>
        Esta ya es la app instalada.
      </Aviso>
    )
  }
  // Mientras se instala, el navegador retira su aviso: el botón se queda hasta tener la respuesta.
  if (modo === 'boton' || ocupado) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-lg leading-snug">Queda en la pantalla de inicio y abre más rápido.</p>
        <Boton
          variante={principal ? 'primario' : 'secundario'}
          ancho={principal}
          ocupado={ocupado}
          onClick={async () => {
            setOcupado(true)
            const respuesta = await instalar()
            setOcupado(false)
            setLista(respuesta === 'aceptada')
          }}
        >
          Instalar la app
        </Boton>
      </div>
    )
  }
  if (modo === 'iphone') return <InstalarEnIphone />
  return (
    <ListaPasos>
      <Paso>Abrir el menú del navegador (los tres puntos).</Paso>
      <Paso>Elegir «Instalar app» o «Agregar a pantalla principal».</Paso>
      <Paso>Confirmar y abrir MurlotApp desde la pantalla de inicio.</Paso>
    </ListaPasos>
  )
}

/**
 * Lo guardado en este celular, en vivo y de todas las personas que lo usaron: lo que se queda en Safari
 * puede ser de quien ya salió.
 */
function useGuardadoEnCelular(): ConteoCola | 'error' | null {
  const [conteo, setConteo] = useState<ConteoCola | 'error' | null>(null)
  useEffect(() => {
    const suscripcion = liveQuery(() => leerEstadoCola(db)).subscribe({
      next: setConteo,
      error: () => setConteo('error'),
    })
    return () => suscripcion.unsubscribe()
  }, [])
  return conteo
}

/** En iPhone la app instalada no ve lo que se guardó en Safari: primero se envía y después se instala. */
function InstalarEnIphone() {
  const conteo = useGuardadoEnCelular()
  const [verPasos, setVerPasos] = useState(false)

  if (conteo === null) return <Cargando texto="Leyendo lo guardado en este celular…" />
  if (conteo !== 'error' && conteo.porEnviar > 0) return <PrimeroEnvia cuantas={conteo.porEnviar} />
  if (conteo !== 'error' && conteo.borradores > 0 && !verPasos) {
    const una = conteo.borradores === 1
    return (
      <Aviso
        tipo="atencion"
        titulo="Hay capturas a medias"
        accion={
          <Boton variante="enlace" onClick={() => setVerPasos(true)}>
            Ver los pasos de todos modos
          </Boton>
        }
      >
        {`Hay ${plural(conteo.borradores, 'captura', 'capturas')} a medias en este celular. `}
        {una
          ? 'Se queda en Safari: la app instalada empieza sin ella. Conviene terminarla y enviarla aquí antes de instalar, o seguir si ya no hace falta.'
          : 'Se quedan en Safari: la app instalada empieza sin ellas. Conviene terminarlas y enviarlas aquí antes de instalar, o seguir si ya no hacen falta.'}
      </Aviso>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-lg leading-snug text-pretty">
        En iPhone, la app instalada guarda sus datos aparte de Safari: primero se instala y después se entra. Quien ya entró
        aquí debe volver a entrar en la app instalada.
      </p>
      <ListaPasos>
        <Paso dibujo={<DibujoCompartir />}>Abrir esta página en Safari y tocar Compartir.</Paso>
        <Paso dibujo={<DibujoAgregarInicio />}>Elegir «Agregar a Inicio».</Paso>
        <Paso>Tocar «Agregar» y abrir MurlotApp desde la pantalla de inicio.</Paso>
      </ListaPasos>
    </div>
  )
}

function PrimeroEnvia({ cuantas }: { cuantas: number }) {
  const { sesion, cargando, roles } = useSesion()
  let accion: ReactNode = null
  if (sesion && espaciosPermitidos(roles).includes('centros')) {
    accion = (
      <EnlaceBoton to="/centros/pendientes" variante="enlace">
        Abrir Por enviar
      </EnlaceBoton>
    )
  } else if (!sesion && !cargando) {
    accion = (
      <EnlaceBoton to="/entrar" variante="enlace">
        Entrar para enviarlas
      </EnlaceBoton>
    )
  }
  return (
    <Aviso tipo="atencion" titulo="Primero hay que enviar lo pendiente" accion={accion}>
      {`Hay ${cuantas} por enviar en este celular. `}
      {cuantas === 1
        ? 'Está guardada en Safari y la app instalada no la verá. Quien la capturó '
        : 'Están guardadas en Safari y la app instalada no las verá. Quien las capturó '}
      debe entrar aquí, en Safari, con señal, y esperar a que «Por enviar» quede vacío. Después se puede volver a esta pantalla.
    </Aviso>
  )
}

function ListaPasos({ children }: { children: ReactNode }) {
  return (
    <ol className="flex max-w-prose list-decimal flex-col gap-4 pl-7 text-lg leading-snug marker:font-bold marker:text-noche">
      {children}
    </ol>
  )
}

function Paso({ dibujo, children }: { dibujo?: ReactNode; children: ReactNode }) {
  return (
    <li className="pl-1">
      <div className="flex items-start justify-between gap-4">
        <span className="min-w-0">{children}</span>
        {dibujo}
      </div>
    </li>
  )
}
