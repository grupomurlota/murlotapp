import { useEffect, useEffectEvent, useRef } from 'react'
import { Navigate, useParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Seccion } from '../../components/Seccion'
import { fechaLarga, sumarDiasFecha } from '../../lib/dominio/fechas'
import { rangoDelInforme } from '../../lib/dominio/informe'
import type { InformeSemanal } from '../../lib/mando/informe'
import type { CapturaLocal } from '../../lib/offline/db'
import { useInforme } from '../../lib/offline/informe'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { VistaInforme } from '../informe/VistaInforme'
import {
  corteDeRuta,
  dijoNo,
  estadoFirma,
  faltantesEnCentro,
  firmaEnServidor,
  rutaFirmar,
  rutaInforme,
  sinEnviar,
  ultimoCorte,
  useSemanaEnCelular,
  type EstadoFirma,
} from './firmaInforme'
import { cuandoFue } from './formatoHora'
import { ROLES_FIRMAN_INFORME } from './permisosCentros'
import { useCatalogoActivo } from './useCatalogoActivo'

/**
 * /centros/informe/:corte? — el informe de la semana para revisarlo (RF-CEN-15). Quien es responsable lo firma desde aquí, el
 * sábado o después. Sin corte en la dirección, el más nuevo.
 */
export function PaginaInforme() {
  const { corte: pedido } = useParams()
  const hoy = fechaHoyMexico()
  if (pedido === undefined) return <InformeDeCorte key={ultimoCorte(hoy)} corte={ultimoCorte(hoy)} hoy={hoy} />
  const corte = corteDeRuta(pedido, hoy)
  if (corte !== pedido) return <Navigate to={corte ? rutaInforme(corte) : '/centros/informe'} replace />
  return <InformeDeCorte key={corte} corte={corte} hoy={hoy} />
}

function InformeDeCorte({ corte, hoy }: { corte: string; hoy: string }) {
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const { roles, persona, sesion } = useSesion()
  const enLinea = useEnLinea()
  const enCelular = useSemanaEnCelular(centro?.id ?? null, corte)
  const { informe, descargadoEn, cargando, actualizando, error, disponible, fresco, reintentar } = useInforme(centro?.id ?? null, corte)
  const firma = tieneAlgunRol(roles, ROLES_FIRMAN_INFORME)
  const sePuedeFirmar = hoy >= corte

  // Cuando termina de llegar lo de este celular, las cifras y la firma ya son otras.
  const todas = enCelular ? [...enCelular.capturas, ...(enCelular.firma ? [enCelular.firma] : [])] : null
  const enCamino = todas?.some((c) => c.estado === 'pendiente' || c.estado === 'enviando')
  const llegadas = enCamino ? 'en camino' : todas?.flatMap((c) => c.enviadaEn ?? []).sort().join()
  const antes = useRef<string | undefined>(undefined)
  const actualizar = useEffectEvent(reintentar)
  useEffect(() => {
    if (llegadas === undefined) return
    if (antes.current !== undefined && antes.current !== llegadas && !enCamino) actualizar()
    antes.current = llegadas
  }, [llegadas, enCamino])

  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!enCelular || cargando) return <Cargando texto="Abriendo el informe…" />
  if (!disponible) {
    // La base todavía no arma el informe: se firma como antes, sin verlo.
    if (firma && sePuedeFirmar) return <Navigate to={rutaFirmar(corte)} replace />
    return (
      <EstadoVacio
        nota="El informe todavía no está listo"
        accion={
          <EnlaceBoton to="/centros/hoy" tamano="captura">
            Volver a Hoy
          </EnlaceBoton>
        }
      />
    )
  }

  const local = enCelular.firma
  const enServidor = firmaEnServidor(catalogo, centro.id, corte)
  const estado = estadoFirma({ firma: informe?.firma, local, enServidor, fresco })
  const otrasSemanas = <OtrasSemanas corte={corte} hoy={hoy} arranque={informe?.arranque ?? null} />

  if (!informe) {
    const paraFirmar = firma && sePuedeFirmar && estado !== 'firmada' && estado !== 'por_enviar'
    return (
      <div className="flex flex-col gap-6">
        <AvisoFirma estado={estado} local={local} actualizando={actualizando} />
        {enLinea && error ? (
          <EstadoVacio
            nota="No pudimos descargar el informe"
            detalle="Revisa tu señal e inténtalo de nuevo."
            accion={
              <Boton tamano="captura" onClick={reintentar}>
                Reintentar
              </Boton>
            }
          />
        ) : (
          <EstadoVacio
            nota={`Necesitas señal una vez para ver el informe${paraFirmar ? ' antes de firmarlo' : ''}`}
            detalle={`Después lo puedes ${firma ? 'revisar y firmar' : 'revisar'} sin señal.`}
          />
        )}
        {otrasSemanas}
      </div>
    )
  }

  const pendientes = sinEnviar(enCelular.capturas).length
  const quien = local?.autorId && local.autorId === (sesion?.user?.id ?? persona?.id) ? (persona?.nombre ?? null) : null
  const visto = local && !informe.firma && (estado === 'por_enviar' || estado === 'firmada') ? conFirmaDelCelular(informe, local, quien) : informe
  return (
    <div className="flex flex-col gap-6">
      {!enLinea || error ? (
        <Aviso tipo="info" icono="sinSenal" tamano="captura" className="print:hidden" titulo={`Este informe es de ${cuandoFue(descargadoEn)}.`}>
          Con señal se actualiza solo.
        </Aviso>
      ) : null}
      {pendientes > 0 ? (
        <Aviso
          tipo="atencion"
          tamano="captura"
          className="print:hidden"
          titulo={pendientes === 1 ? '1 captura de esta semana sigue en tu celular.' : `${pendientes} capturas de esta semana siguen en tu celular.`}
          accion={
            <EnlaceBoton to="/centros/pendientes" variante="enlace" tamano="captura">
              Ver lo que está por enviar
            </EnlaceBoton>
          }
        >
          No cuentan como faltantes, pero sus números todavía no están aquí.
        </Aviso>
      ) : null}
      <AvisoFirma estado={estado} local={local} actualizando={actualizando} />

      <VistaInforme informe={visto} faltantes={faltantesEnCentro(catalogo, centro, corte, informe, enCelular.capturas)} fotos="al_pedir" />

      {firma && (estado === 'falta' || estado === 'con_error') ? (
        sePuedeFirmar ? (
          <Seccion titulo="Falta firmar" className="print:hidden">
            {estado === 'falta' && (dijoNo(local) || enServidor) ? <p className="text-lg leading-snug">El informe se envió con «No» en la firma. Ábrelo y elige «Sí» para firmarlo.</p> : null}
            {estado === 'falta' && enServidor && !local ? <DeOtroCelular escrito={informe.sin_firmar} /> : null}
            <EnlaceBoton to={rutaFirmar(corte)} tamano="captura" ancho>
              Revisar y firmar
            </EnlaceBoton>
          </Seccion>
        ) : (
          <p className="text-lg leading-snug print:hidden">{`Se firma desde el ${fechaLarga(corte)}.`}</p>
        )
      ) : null}
      {otrasSemanas}
    </div>
  )
}

/** Lo que escribió quien contestó «No»: no baja al formulario de este celular, y un campo vacío no lo borra en la base. */
function DeOtroCelular({ escrito }: { escrito: InformeSemanal['sin_firmar'] }) {
  if (!escrito) return <p className="text-lg leading-snug">Se envió desde otro celular. Si llevaba un comentario, sigue guardado; si escribes otro, lo reemplaza.</p>
  const { nombre, comentario, motivo_faltantes: motivo } = escrito
  return (
    <div className="flex flex-col gap-2 text-lg leading-snug wrap-anywhere">
      <p>{nombre ? `Lo envió ${nombre} desde otro celular.` : 'Se envió desde otro celular.'}</p>
      {comentario || motivo ? (
        <>
          <dl className="flex flex-col gap-2">
            {comentario ? (
              <div>
                <dt className="font-bold">Comentario</dt>
                <dd className="whitespace-pre-line">{`«${comentario}»`}</dd>
              </div>
            ) : null}
            {motivo ? (
              <div>
                <dt className="font-bold">Por qué faltaron rutinas</dt>
                <dd className="whitespace-pre-line">{`«${motivo}»`}</dd>
              </div>
            ) : null}
          </dl>
          <p>Al firmar, esos espacios te salen vacíos. Si los dejas así, esto se queda; si escribes, lo reemplaza.</p>
        </>
      ) : null}
    </div>
  )
}

/** Mientras el servidor no manda la firma, la de este celular, con las cifras que hay aquí. */
function conFirmaDelCelular(informe: InformeSemanal, local: CapturaLocal, nombre: string | null): InformeSemanal {
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const faltaban = local.datos.rutinas_faltantes
  return {
    ...informe,
    firma: {
      nombre,
      firmado_en: local.capturadoEn,
      comentario: texto(local.datos.comentario),
      motivo_faltantes: texto(local.datos.motivo_faltantes),
      rutinas_faltantes: typeof faltaban === 'number' ? faltaban : null,
      llegaron_despues: 0,
      contenido: informe.actual,
    },
  }
}

function AvisoFirma({ estado, local, actualizando }: { estado: EstadoFirma; local: CapturaLocal | null; actualizando: boolean }) {
  if (estado === 'por_enviar') {
    return (
      <Aviso tipo="info" tamano="captura" className="print:hidden" titulo="La firma está guardada en tu celular.">
        Se envía sola en cuanto haya señal.
      </Aviso>
    )
  }
  if (estado === 'con_error') {
    return (
      <Aviso tipo="error" anunciar={false} tamano="captura" className="print:hidden" titulo="La firma no se pudo enviar.">
        {local?.ultimoError ?? 'Ábrela para corregirla.'}
      </Aviso>
    )
  }
  if (estado === 'sin_confirmar' && !actualizando) {
    return (
      <Aviso tipo="info" tamano="captura" className="print:hidden" titulo="El informe de esta semana ya se envió desde otro celular.">
        Con señal verás si quedó firmado.
      </Aviso>
    )
  }
  return null
}

/** Reemplazan la pantalla: la flecha regresa a donde se abrió el informe, no semana por semana. */
function OtrasSemanas({ corte, hoy, arranque }: { corte: string; hoy: string; arranque: string | null }) {
  const [anterior, siguiente] = [sumarDiasFecha(corte, -7), sumarDiasFecha(corte, 7)]
  const hayAnterior = arranque === null || arranque <= rangoDelInforme(anterior).hasta
  const haySiguiente = siguiente <= ultimoCorte(hoy)
  if (!hayAnterior && !haySiguiente) return null
  return (
    <nav aria-label="Otras semanas" className="flex flex-wrap gap-x-6 gap-y-2 print:hidden">
      {hayAnterior ? (
        <EnlaceBoton to={rutaInforme(anterior)} replace variante="enlace" tamano="captura">
          Semana anterior
        </EnlaceBoton>
      ) : null}
      {haySiguiente ? (
        <EnlaceBoton to={rutaInforme(siguiente)} replace variante="enlace" tamano="captura">
          Semana siguiente
        </EnlaceBoton>
      ) : null}
    </nav>
  )
}
