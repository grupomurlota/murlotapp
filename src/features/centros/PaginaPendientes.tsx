import { useEffect, useReducer, useState } from 'react'
import { liveQuery } from 'dexie'
import { Aviso } from '../../components/Aviso'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { plantillaPorId, type CatalogoCentro } from '../../lib/offline/cache'
import { esDe, listarBorradores, listarPendientes, reintentarAhora } from '../../lib/offline/cola'
import { conteoContados, listarConteos } from '../../lib/offline/conteos'
import { fechaLarga } from '../../lib/dominio/fechas'
import type { Incidencia } from '../../lib/dominio/incidencias'
import { db, esDeCola, TIPO_INCIDENCIA, TIPO_INCIDENCIA_CAMBIO, type CapturaLocal, type ConteoBorrador, type EnvioCola, type PayloadCajaLocal, type PayloadEntrega, type PayloadRegistro } from '../../lib/offline/db'
import { cambiosEnEspera, esperaParvada, parvadasSinCrear } from '../../lib/offline/dependencias'
import type { MovimientoParvada } from '../../lib/offline/operacion'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import { nombreCentro } from '../../lib/nombreCentro'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { respuestasDeOtras, respuestasSinEnviar } from '../casos/borradores'
import { cuandoFue } from './formatoHora'
import { useCatalogoCentro } from '../../lib/offline/useCatalogoCentro'
import { DescartarCaptura } from './captura/DescartarCaptura'
import { listarCajaSinEnviar } from '../../lib/offline/cajaChica'
import { listarRegistrosSinEnviar, pendientesDeRegistros } from '../../lib/offline/pendientesCentro'
import { listarEntregasSinEnviar } from '../../lib/offline/entregasCentro'
import { EntregaSinEnviar, EstadoEnvioEntrega } from '../clientes/EntregaSinEnviar'
import { MovimientoSinEnviar } from './MovimientoSinEnviar'
import { esAnulacion, porQueNoSeAnulo } from './operacion/anulacion'
import { DescartarConteo } from './operacion/DescartarConteo'
import { NOMBRE_MOVIMIENTO } from './operacion/formato'
import { fechaCorta } from './operacion/textos'
import { RegistroSinEnviar } from './RegistroSinEnviar'
import { RespuestaEscrita } from './RespuestaEscrita'

const esPendiente = (e: EnvioCola) => e.tipo === TIPO_INCIDENCIA || e.tipo === TIPO_INCIDENCIA_CAMBIO

interface Listas {
  pendientes: CapturaLocal[]
  borradores: CapturaLocal[]
  /** Conteos de la bodega a medias de la persona. */
  conteos: ConteoBorrador[]
  /** De otra persona que usó este celular: aquí no se tocan. */
  deOtraPersona: CapturaLocal[]
  /** Cuántos conteos de la bodega dejó a medias otra persona. */
  conteosDeOtra: number
  /** Las entregas, los movimientos de caja chica y los demás registros de otra persona, sin decir qué son. */
  enviosDeOtra: { enEspera: number; conError: number }
  /** Movimientos de caja chica de la persona, de todos los centros. */
  caja: EnvioCola[]
  /** Pendientes del centro con sus cambios, visitas y datos revisados, de la persona y de todos los centros. */
  registros: EnvioCola[]
  /** Entregas de pedidos, de la persona y de todos los centros. */
  entregas: EnvioCola[]
  /** El pendiente de cada registro. */
  pendienteDe: Map<string, Incidencia>
  /** Registros que esperan a que llegue su pendiente o su entrada. */
  esperanPendiente: Set<string>
  /** Parvadas nuevas cuya separación no ha llegado al servidor. */
  sinCrear: Set<string>
  /** Nombre de cada centro guardado en el celular. */
  centros: Map<string, string>
}

/** Lo que falta por enviar, separando lo de quien tiene la sesión de lo de otras personas. */
function useSinEnviar(personaId: string | null): Listas | 'error' | null {
  const [listas, setListas] = useState<Listas | 'error' | null>(null)
  useEffect(() => {
    const quien = personaId ?? undefined
    const suscripcion = liveQuery(async () => {
      const pendientes = await listarPendientes()
      const borradores = await listarBorradores()
      const registros = await listarRegistrosSinEnviar(quien)
      const conteos = await listarConteos()
      const ajenos = await db.cola.where('estado').anyOf('pendiente', 'enviando', 'error').filter((e) => !esDeCola(e, quien)).toArray()
      const ajenosConError = ajenos.filter((e) => e.estado === 'error').length
      return {
        pendientes: pendientes.filter((c) => esDe(c, quien)),
        borradores: borradores.filter((c) => esDe(c, quien)),
        conteos: conteos.filter((c) => esDe(c, quien)),
        conteosDeOtra: conteos.filter((c) => !esDe(c, quien)).length,
        deOtraPersona: [...pendientes, ...borradores].filter((c) => !esDe(c, quien)),
        enviosDeOtra: { enEspera: ajenos.length - ajenosConError, conError: ajenosConError },
        caja: await listarCajaSinEnviar(quien),
        registros,
        entregas: await listarEntregasSinEnviar(quien),
        pendienteDe: await pendientesDeRegistros(registros),
        esperanPendiente: await cambiosEnEspera(registros),
        sinCrear: await parvadasSinCrear(),
        centros: new Map((await db.centros.toArray()).map((c) => [c.id, c.nombre])),
      }
    }).subscribe({
      next: setListas,
      error: () => setListas('error'),
    })
    return () => suscripcion.unsubscribe()
  }, [personaId])
  return listas
}

interface Descripcion {
  /** Lo primero que se lee: la parvada o el área; si no hay, la rutina. */
  titulo: string
  /** La rutina, si el título es el lugar. */
  detalle: string | null
  /** «Bitácora diaria de reproductoras de REP-DOMI-01»: para el lector de pantalla y las preguntas. */
  completo: string
}

/** Qué captura es, en palabras, con lo guardado en el celular. Nunca muestra la clave de la rutina. */
function describir(c: CapturaLocal, catalogo: CatalogoCentro | null, movimientos: readonly MovimientoParvada[] = []): Descripcion {
  const plantilla = catalogo
    ? (plantillaPorId(catalogo, c.plantillaId) ?? catalogo.plantillas.find((p) => p.codigo === c.plantillaCodigo))
    : undefined
  const parvada = c.parvadaId ? catalogo?.parvadas.find((p) => p.id === c.parvadaId) : undefined
  const idArea = c.areaId ?? parvada?.area_id ?? null
  const area = idArea ? catalogo?.areas.find((a) => a.id === idArea) : undefined
  const lugar = [parvada?.codigo, area?.nombre].filter(Boolean).join(', ')
  // La anulación de algo que se capturó en otro celular solo trae su motivo: lo demás está en los movimientos descargados.
  const anulado = esAnulacion(c) ? movimientos.find((m) => m.id === c.id) : undefined
  const movimiento = c.plantillaCodigo === 'R-07' ? NOMBRE_MOVIMIENTO[String(c.datos.tipo ?? anulado?.tipo)] : undefined
  const aves = c.datos.aves ?? anulado?.aves
  const rutina = esAnulacion(c)
    ? movimiento ? `Anulación: ${movimiento.toLowerCase()}` : 'Anulación de un movimiento'
    : (movimiento ?? plantilla?.nombre ?? 'Rutina guardada')
  const conAves = movimiento && typeof aves === 'number' ? `${rutina}, ${plural(aves, 'ave', 'aves')}` : rutina
  const delDia = esAnulacion(c) ? `del ${fechaCorta(anulado?.fecha ?? c.fecha)}` : null
  const detalle = [conAves, delDia].filter(Boolean).join(', ')
  const nombre = [rutina, delDia].filter(Boolean).join(' ')
  // Un conteo son varias capturas de la misma rutina: se distinguen por su producto.
  const producto = c.plantillaCodigo === 'R-08' && typeof c.datos.producto === 'string' ? c.datos.producto : ''
  if (producto) {
    const que = NOMBRE_MOVIMIENTO[String(c.datos.tipo_movimiento)] ?? rutina
    return { titulo: producto, detalle: que, completo: `${que} de ${producto}` }
  }
  if (!lugar) return { titulo: detalle, detalle: null, completo: nombre }
  return { titulo: lugar, detalle, completo: `${nombre} de ${parvada?.codigo ?? lugar}` }
}

/** Distingue dos anulaciones del mismo día. */
function MotivoAnulacion({ captura: c }: { captura: CapturaLocal }) {
  const motivo = esAnulacion(c) && typeof c.datos.motivo_anulacion === 'string' ? c.datos.motivo_anulacion.trim() : ''
  return motivo ? <span className="block wrap-anywhere">{`Motivo: ${motivo}`}</span> : null
}

/** «1 con error, 2 por enviar» */
function cuantosFaltan(envios: readonly EnvioCola[]): string {
  const conError = envios.filter((e) => e.estado === 'error').length
  return faltanEnPalabras(conError, envios.length - conError)
}
function faltanEnPalabras(conError: number, porEnviar: number): string {
  return [conError > 0 ? `${conError} con error` : null, porEnviar > 0 ? `${porEnviar} por enviar` : null].filter(Boolean).join(', ')
}

const primeroConError = (envios: readonly EnvioCola[]) => [...envios].sort((a, b) => Number(b.estado === 'error') - Number(a.estado === 'error'))

/** Alinea lo que va debajo de un renglón con su texto (huevo de 40 px y 12 de separación). */
const BAJO_EL_TEXTO = 'pl-13'

/** A dónde se va para seguir o corregir una captura: se abre con sus propios datos, de cualquier día. */
function rutaDe(c: CapturaLocal): string {
  return `/centros/capturas/${encodeURIComponent(c.id)}`
}

/**
 * Pendientes por enviar (RF-CEN-04, docs/05 «Confianza sin señal»): lo guardado en el celular que
 * aún no llega al servidor, con su estado, último intento y el botón «Reintentar». Primero lo que tiene
 * error, porque es lo único que necesita que alguien haga algo. Los borradores
 * van aparte (no se envían hasta que los termines). Los pendientes del centro tienen su propia pantalla: aquí solo
 * salen los que no se han enviado, para resolver los rechazados. Igual las entregas a clientes. La caja chica se lista completa, de todos los
 * centros de la persona, sin el monto: ese solo se ve en Caja chica.
 */
export function PaginaPendientes() {
  const { centroActivo, centros: centrosDeSesion, sesion } = useSesion()
  const { catalogo, operacion } = useCatalogoCentro(centroActivo?.id ?? null)
  const listas = useSinEnviar(sesion?.user?.id ?? null)
  const enLinea = useEnLinea()
  const [reintentando, setReintentando] = useState(false)
  // Las respuestas a clientes no están en la base del celular: se leen al dibujar, y otra vez al descartar una.
  const [, volverALeer] = useReducer((n: number) => n + 1, 0)

  if (!listas) return <Cargando texto="Leyendo lo guardado en tu celular…" />
  if (listas === 'error') {
    return (
      <Aviso tipo="error" tamano="captura" titulo="No pudimos leer lo guardado en tu celular.">
        Cierra la app y vuelve a abrirla.
      </Aviso>
    )
  }
  const { pendientes, borradores, conteos, deOtraPersona, conteosDeOtra, enviosDeOtra, caja, registros, entregas, pendienteDe, esperanPendiente, sinCrear, centros } = listas
  const uid = sesion?.user?.id ?? ''
  const respuestas = respuestasSinEnviar(uid)
  const centroDe = (e: EnvioCola) => (e.payload as PayloadCajaLocal).movimiento.centro_id
  const centroEnPalabras = (id: string) => {
    const nombre = centrosDeSesion.find((c) => c.id === id)?.nombre ?? centros.get(id)
    return nombre ? nombreCentro(nombre) : 'Otro centro'
  }
  /** La rutina y, si es de otro centro, cuál. */
  const detalleDe = (c: CapturaLocal, detalle: string | null) =>
    [detalle, c.centroId === centroActivo?.id ? null : centroEnPalabras(c.centroId)].filter(Boolean).join(', ') || undefined
  const conError = pendientes.filter((c) => c.estado === 'error')
  const porAbrir = conError.filter((c) => !esAnulacion(c))
  const enEspera = pendientes.filter((c) => c.estado !== 'error')
  const ajenasConError = deOtraPersona.filter((c) => c.estado === 'error').length
  const ajenasAMedias = deOtraPersona.filter((c) => c.estado === 'borrador').length
  const deOtra = {
    enEspera: deOtraPersona.length - ajenasConError - ajenasAMedias + enviosDeOtra.enEspera,
    conError: ajenasConError + enviosDeOtra.conError,
    aMedias: ajenasAMedias + conteosDeOtra + respuestasDeOtras(uid),
  }
  const totalDeOtra = deOtra.enEspera + deOtra.conError + deOtra.aMedias
  const nadaEnEspera = pendientes.length + caja.length + registros.length + entregas.length === 0

  const reintentar = async () => {
    if (reintentando) return
    setReintentando(true)
    try {
      await reintentarAhora()
    } finally {
      setReintentando(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {nadaEnEspera ? (
        borradores.length + conteos.length + respuestas.length + totalDeOtra === 0 ? (
          <EstadoVacio
            celebracion
            nota="¡Todo enviado!"
            detalle="No tienes capturas, pendientes del centro, visitas, datos revisados, entregas ni movimientos de caja chica esperando señal en este celular."
          />
        ) : (
          // Con algo a medias o de otra persona no se celebra: daría a entender que ya no falta nada.
          <p className="flex items-start gap-2 text-lg leading-snug">
            <Icono nombre="completo" className="mt-0.5 size-6 shrink-0 text-exito" />
            <span>Nada tuyo está esperando señal.</span>
          </p>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-lg leading-snug">
            {enLinea
              ? 'Se envía solo. Si algo tiene error, ábrelo para corregirlo.'
              : 'No hay señal. Todo está guardado en tu celular y se enviará solo cuando vuelva.'}
          </p>
          <Boton tamano="captura" ancho ocupado={reintentando} textoOcupado="Reintentando…" onClick={reintentar}>
            <Icono nombre="reintentar" className="size-6" />
            Reintentar
          </Boton>
        </div>
      )}

      {conError.length > 0 ? (
        <Seccion titulo={plural(conError.length, 'captura con error', 'capturas con error')} detalle={porAbrir.length === 0 ? undefined : porAbrir.length === 1 ? 'Ábrela para ver qué falta.' : 'Ábrelas para ver qué falta.'}>
          <ListaFilas>
            {conError.map((c) => {
              const d = describir(c, catalogo, operacion?.movimientos)
              return (
                <li key={c.id}>
                  <FilaLista
                    como="article"
                    huevo="por_enviar"
                    titulo={d.titulo}
                    nivel={3}
                    detalle={detalleDe(c, d.detalle)}
                    masDetalle={
                      <>
                        <Insignia estado="alerta" icono="error" texto="Con error" />
                        <span className="block">Capturada {cuandoFue(c.capturadoEn)}</span>
                        <MotivoAnulacion captura={c} />
                        {c.ultimoIntento ? <span className="block">Último intento: {cuandoFue(c.ultimoIntento)}</span> : null}
                      </>
                    }
                  >
                    <div className="flex flex-col gap-3">
                      <p className="text-lg font-semibold leading-snug text-error">{esAnulacion(c) ? porQueNoSeAnulo(c) : (c.ultimoError ?? 'No se pudo enviar.')}</p>
                      {esAnulacion(c) ? (
                        <p className="text-lg leading-snug">Reintenta el envío o descarta la anulación.</p>
                      ) : (
                        <EnlaceBoton to={rutaDe(c)} variante="secundario" tamano="captura" ancho>
                          Abrir y revisar
                          <span className="sr-only">{` ${d.completo}`}</span>
                        </EnlaceBoton>
                      )}
                      <DescartarCaptura captura={c} nombre={d.completo} />
                    </div>
                  </FilaLista>
                </li>
              )
            })}
          </ListaFilas>
        </Seccion>
      ) : null}

      {[
        { titulo: 'Pendientes del centro', suyos: registros.filter(esPendiente) },
        { titulo: 'Visitas y datos revisados', suyos: registros.filter((e) => !esPendiente(e)) },
      ].map(({ titulo, suyos }) =>
        suyos.length > 0 ? (
          <Seccion key={titulo} titulo={titulo} detalle={cuantosFaltan(suyos)}>
            <ListaFilas>
              {primeroConError(suyos).map((e) => (
                <li key={e.id}>
                  <RegistroSinEnviar
                    envio={e}
                    centro={centroEnPalabras(String((e.payload as PayloadRegistro).fila.centro_id))}
                    pendiente={pendienteDe.get(e.id)}
                    espera={esperanPendiente.has(e.id)}
                  />
                </li>
              ))}
            </ListaFilas>
          </Seccion>
        ) : null,
      )}

      {entregas.length > 0 ? (
        <Seccion titulo="Entregas a clientes" detalle={cuantosFaltan(entregas)}>
          <ListaFilas>
            {primeroConError(entregas).map((e) => {
              const { entrega, p } = e.payload as PayloadEntrega
              const aqui = entrega.centro_id === centroActivo?.id
              return (
                <li key={e.id}>
                  <FilaLista
                    como="article"
                    huevo="por_enviar"
                    titulo={`Entrega de ${entrega.nombre}`}
                    nivel={3}
                    detalle={[
                      `${p.estado === 'entregada' ? 'Entregada el' : p.estado === 'cancelada' ? 'Cancelada, era el' : 'Cambia para el'} ${fechaLarga(p.fecha_efectiva)}`,
                      aqui ? null : centroEnPalabras(entrega.centro_id ?? ''),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    masDetalle={
                      <>
                        <EstadoEnvioEntrega envio={e} />
                        <span className="block">Guardada {cuandoFue(e.creadoEn)}</span>
                      </>
                    }
                  >
                    {e.estado === 'error' || e.ultimoError ? (
                      <EntregaSinEnviar
                        envio={e}
                        corregir={
                          aqui ? (
                            <EnlaceBoton to="/centros/clientes/entregas" variante="secundario" tamano="captura" ancho>
                              Corregir <span className="sr-only">{`la entrega de ${entrega.nombre}`}</span>
                            </EnlaceBoton>
                          ) : (
                            <p className="text-lg leading-snug">Para corregirla, elige ese centro y abre sus entregas.</p>
                          )
                        }
                      />
                    ) : null}
                  </FilaLista>
                </li>
              )
            })}
          </ListaFilas>
        </Seccion>
      ) : null}

      {enEspera.length > 0 ? (
        <Seccion titulo={plural(enEspera.length, 'captura por enviar', 'capturas por enviar')}>
          <ListaFilas>
            {enEspera.map((c) => {
              const d = describir(c, catalogo, operacion?.movimientos)
              return (
                <li key={c.id}>
                  <FilaLista
                    como="article"
                    huevo="por_enviar"
                    titulo={d.titulo}
                    nivel={3}
                    detalle={detalleDe(c, d.detalle)}
                    masDetalle={
                      <>
                        <span className="text-tinta">{c.estado === 'enviando' ? 'Enviando…' : 'Por enviar'}</span>
                        <span className="block">Capturada {cuandoFue(c.capturadoEn)}</span>
                        <MotivoAnulacion captura={c} />
                        <span className="block">
                          {esperaParvada(c, sinCrear)
                            ? 'Espera a que se envíe la separación que creó la parvada nueva.'
                            : c.ultimoIntento
                              ? `Último intento: ${cuandoFue(c.ultimoIntento)}`
                              : 'Aún no se intenta enviar.'}
                        </span>
                        {c.ultimoError ? <span className="block">{c.ultimoError}</span> : null}
                      </>
                    }
                  />
                </li>
              )
            })}
          </ListaFilas>
        </Seccion>
      ) : null}

      {caja.length > 0 ? (
        <Seccion titulo={plural(caja.length, 'movimiento de caja chica por enviar', 'movimientos de caja chica por enviar')}>
          <ListaFilas>
            {caja.map((e) => (
              <li key={e.id}>
                <MovimientoSinEnviar envio={e} centro={centroEnPalabras(centroDe(e))} />
              </li>
            ))}
          </ListaFilas>
          {caja.some((e) => centroDe(e) === centroActivo?.id) ? (
            <EnlaceBoton to="/centros/caja" variante="enlace" tamano="captura" className="self-start">
              Ver caja chica
            </EnlaceBoton>
          ) : null}
        </Seccion>
      ) : null}

      {borradores.length + conteos.length + respuestas.length > 0 ? (
        <Seccion titulo="A medias" detalle="Están guardadas en tu celular, pero no se envían hasta que las termines.">
          <ListaFilas>
            {conteos.map((c) => {
              const aqui = c.centroId === centroActivo?.id
              return (
                <li key={`${c.centroId}|${c.autorId}`}>
                  <FilaLista
                    como="article"
                    // La pantalla del conteo es la del centro elegido.
                    a={aqui ? '/centros/inventario/conteo' : undefined}
                    verbo={aqui ? 'Seguir con el' : undefined}
                    huevo="a_medias"
                    titulo="Conteo de la bodega"
                    nivel={3}
                    detalle={[plural(conteoContados(c), 'producto contado', 'productos contados'), aqui ? null : centroEnPalabras(c.centroId)].filter(Boolean).join(', ')}
                    masDetalle={`Empezado ${cuandoFue(c.creadoEn)}${aqui ? '' : '. Elige ese centro para seguirlo.'}`}
                  >
                    <div className={BAJO_EL_TEXTO}>
                      <DescartarConteo conteo={c} />
                    </div>
                  </FilaLista>
                </li>
              )
            })}
            {borradores.map((c) => {
              const d = describir(c, catalogo, operacion?.movimientos)
              return (
                <li key={c.id}>
                  <FilaLista
                    como="article"
                    a={rutaDe(c)}
                    verbo="Seguir capturando"
                    huevo="a_medias"
                    titulo={d.titulo}
                    nivel={3}
                    detalle={detalleDe(c, d.detalle)}
                    masDetalle={`Empezada ${cuandoFue(c.capturadoEn)}`}
                  >
                    <div className={BAJO_EL_TEXTO}>
                      <DescartarCaptura captura={c} nombre={d.completo} />
                    </div>
                  </FilaLista>
                </li>
              )
            })}
            {respuestas.map((r) => (
              <li key={r.casoId}>
                <RespuestaEscrita respuesta={r} uid={uid} variosCentros={centrosDeSesion.length > 1} alDescartar={volverALeer} />
              </li>
            ))}
          </ListaFilas>
        </Seccion>
      ) : null}

      {totalDeOtra > 0 ? (
        <Seccion titulo="De otra persona en este celular">
          {deOtra.enEspera > 0 ? (
            <p className="text-lg leading-snug">
              {plural(deOtra.enEspera, 'registro espera', 'registros esperan')} a que vuelva a entrar en este celular quien{' '}
              {deOtra.enEspera === 1 ? 'lo guardó. Se envía' : 'los guardó. Se envían'} con su sesión, no con la tuya.
            </p>
          ) : null}
          {deOtra.conError > 0 ? (
            <p className="text-lg leading-snug">
              {deOtra.conError === 1 ? '1 registro no se aceptó. Lo corrige quien lo guardó' : `${deOtra.conError} registros no se aceptaron. Los corrige quien los guardó`}, con su sesión.
            </p>
          ) : null}
          {deOtra.aMedias > 0 ? (
            <p className="text-lg leading-snug">
              {deOtra.aMedias === 1 ? '1 registro quedó a medias. No se envía hasta que lo termine' : `${deOtra.aMedias} registros quedaron a medias. No se envían hasta que los termine`} quien{' '}
              {deOtra.aMedias === 1 ? 'lo guardó' : 'los guardó'}.
            </p>
          ) : null}
          {deOtraPersona.length + enviosDeOtra.enEspera + enviosDeOtra.conError > 0 ? (
            <ListaFilas>
              {deOtraPersona.map((c) => {
                const d = describir(c, catalogo, operacion?.movimientos)
                return (
                  <FilaLista
                    key={c.id}
                    huevo={c.estado === 'borrador' ? 'a_medias' : 'por_enviar'}
                    titulo={d.titulo}
                    detalle={detalleDe(c, d.detalle)}
                    masDetalle={
                      <>
                        {c.estado === 'error' ? (
                          <Insignia estado="alerta" icono="error" texto="Con error" />
                        ) : (
                          <span className="block text-tinta">{c.estado === 'borrador' ? 'A medias' : 'Por enviar'}</span>
                        )}
                        <span className="block">Capturada {cuandoFue(c.capturadoEn)}</span>
                      </>
                    }
                  />
                )
              })}
              {enviosDeOtra.enEspera + enviosDeOtra.conError > 0 ? (
                <FilaLista
                  huevo="por_enviar"
                  titulo="Entregas, caja chica, visitas, datos revisados y pendientes del centro"
                  detalle={faltanEnPalabras(enviosDeOtra.conError, enviosDeOtra.enEspera)}
                />
              ) : null}
            </ListaFilas>
          ) : null}
        </Seccion>
      ) : null}
    </div>
  )
}
