import { useEffect, useState, type ReactNode } from 'react'
import { liveQuery } from 'dexie'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { t } from '../../lib/idioma/idioma'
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

  if (lista) return <Aviso tipo="exito">{t('Lista. Ya se puede abrir desde la pantalla de inicio.')}</Aviso>
  if (modo === 'instalada') {
    return (
      <Aviso tipo="exito" anunciar={false}>
        {t('Esta ya es la app instalada.')}
      </Aviso>
    )
  }
  // Mientras se instala, el navegador retira su aviso: el botón se queda hasta tener la respuesta.
  if (modo === 'boton' || ocupado) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-lg leading-snug">{t('Queda en la pantalla de inicio y abre más rápido.')}</p>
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
          {t('Instalar la app')}
        </Boton>
      </div>
    )
  }
  if (modo === 'iphone') return <InstalarEnIphone />
  return (
    <ListaPasos>
      <Paso>{t('Abrir el menú del navegador (los tres puntos).')}</Paso>
      <Paso>{t('Elegir «Instalar app» o «Agregar a pantalla principal».')}</Paso>
      <Paso>{t('Confirmar y abrir MurlotApp desde la pantalla de inicio.')}</Paso>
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

  if (conteo === null) return <Cargando texto={t('Leyendo lo guardado en este celular…')} />
  if (conteo !== 'error' && conteo.porEnviar > 0) return <PrimeroEnvia cuantas={conteo.porEnviar} />
  if (conteo !== 'error' && conteo.borradores > 0 && !verPasos) {
    return (
      <Aviso
        tipo="atencion"
        titulo={t('Hay capturas a medias')}
        accion={
          <Boton variante="enlace" onClick={() => setVerPasos(true)}>
            {t('Ver los pasos de todos modos')}
          </Boton>
        }
      >
        {conteo.borradores === 1
          ? t(
              'Hay 1 captura a medias en este celular. Se queda en Safari: la app instalada empieza sin ella. Conviene terminarla y enviarla aquí antes de instalar, o seguir si ya no hace falta.',
            )
          : t(
              'Hay {n} capturas a medias en este celular. Se quedan en Safari: la app instalada empieza sin ellas. Conviene terminarlas y enviarlas aquí antes de instalar, o seguir si ya no hacen falta.',
              { n: conteo.borradores },
            )}
      </Aviso>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-lg leading-snug text-pretty">
        {t(
          'En iPhone, la app instalada guarda sus datos aparte de Safari: primero se instala y después se entra. Quien ya entró aquí debe volver a entrar en la app instalada.',
        )}
      </p>
      <ListaPasos>
        <Paso dibujo={<DibujoCompartir />}>{t('Abrir esta página en Safari y tocar Compartir.')}</Paso>
        <Paso dibujo={<DibujoAgregarInicio />}>{t('Elegir «Agregar a Inicio».')}</Paso>
        <Paso>{t('Tocar «Agregar» y abrir MurlotApp desde la pantalla de inicio.')}</Paso>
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
        {t('Abrir Por enviar')}
      </EnlaceBoton>
    )
  } else if (!sesion && !cargando) {
    accion = (
      <EnlaceBoton to="/entrar" variante="enlace">
        {t('Entrar para enviarlas')}
      </EnlaceBoton>
    )
  }
  return (
    <Aviso tipo="atencion" titulo={t('Primero hay que enviar lo pendiente')} accion={accion}>
      {cuantas === 1
        ? t(
            'Hay 1 por enviar en este celular. Está guardada en Safari y la app instalada no la verá. Quien la capturó debe entrar aquí, en Safari, con señal, y esperar a que «Por enviar» quede vacío. Después se puede volver a esta pantalla.',
          )
        : t(
            'Hay {n} por enviar en este celular. Están guardadas en Safari y la app instalada no las verá. Quien las capturó debe entrar aquí, en Safari, con señal, y esperar a que «Por enviar» quede vacío. Después se puede volver a esta pantalla.',
            { n: cuantas },
          )}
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
