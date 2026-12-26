import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { plural } from '../../components/trenteraConteo'
import { db } from '../../lib/offline/db'
import { detenerSincronizacion, reintentarAhora } from '../../lib/offline/sincronizar'
import { leerEstadoCola, useEstadoCola, type EstadoCola } from '../../lib/offline/useEstadoCola'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { respuestasSinEnviar } from '../casos/borradores'
import { SalirPortal } from '../portal/SalirPortal'
import { MarcoAcceso } from './MarcoAcceso'
import { useTrato } from './useTrato'

type Conteo = Pick<EstadoCola, 'porEnviar' | 'conError' | 'borradores'> & {
  /** Respuestas a clientes escritas y sin enviar. */
  respuestas: number
}

const NO_SALIO = 'No se pudo enviar todo. Sigue guardado en tu celular.'
const NO_LEIDO = 'No pudimos revisar lo guardado en tu celular. Salir no lo borra.'

interface Renglon {
  icono: NombreIcono
  texto: string
}

/** Lo guardado que se muestra, en singular o plural. «Por enviar» no incluye lo que tiene error. */
function renglones({ porEnviar, conError, borradores, respuestas }: Conteo): Renglon[] {
  const sinError = porEnviar - conError
  const lista: Renglon[] = []
  if (sinError > 0) lista.push({ icono: 'pendiente', texto: `${sinError} por enviar` })
  if (conError > 0) lista.push({ icono: 'error', texto: `${conError} con error` })
  if (borradores > 0) lista.push({ icono: 'lapiz', texto: `${borradores} a medias` })
  if (respuestas > 0) lista.push({ icono: 'capturar', texto: plural(respuestas, 'respuesta a un cliente sin enviar', 'respuestas a clientes sin enviar') })
  return lista
}

/** Lo mismo en una sola frase, para anunciarlo a los lectores de pantalla. */
function resumen(conteo: Conteo): string {
  const textos = renglones(conteo).map((r) => r.texto)
  return textos.length > 0 ? `Guardado en tu celular: ${textos.join(', ')}.` : 'Revisado: no tienes nada por enviar.'
}

/** Un cliente no tiene capturas por enviar: su aviso para salir es otro. */
export function Salir() {
  return useTrato() === 'usted' ? <SalirPortal /> : <SalirEquipo />
}

/**
 * Antes de cerrar la sesión en este celular muestra lo que sigue guardado de la persona y pide
 * confirmación. Salir no borra nada; al quedar sin sesión, la guarda lleva a /entrar.
 */
function SalirEquipo() {
  const { sesion, salir, destinoAcceso, centroActivo } = useSesion()
  const navigate = useNavigate()
  const { key } = useLocation()
  const personaId = sesion?.user?.id ?? null
  const cola = useEstadoCola(personaId)
  // No se envían solas ni con «Enviar ahora»: la persona las envía desde su caso.
  const respuestas = respuestasSinEnviar(personaId).length
  const [saliendo, setSaliendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  // Lo último que se anuncia: el primer conteo y cómo terminó «Enviar ahora»; no cada cambio.
  const [anuncio, setAnuncio] = useState<string | null>(null)
  if (anuncio === null && cola.contado) setAnuncio(resumen({ ...cola, respuestas }))

  // El conteo arranca el envío automático: se detiene al dejar esta pantalla. Centros lo vuelve a
  // arrancar al abrirse.
  useEffect(() => () => detenerSincronizacion(), [])

  // Si «Enviar ahora» desaparece teniendo el foco, el foco pasa a «Quedarme», que no cierra nada.
  const zonaQuedarme = useRef<HTMLDivElement>(null)
  const zonaEnviar = useCallback((zona: HTMLDivElement | null) => {
    if (!zona) return
    return () => {
      if (zona.contains(document.activeElement)) zonaQuedarme.current?.querySelector('button')?.focus()
    }
  }, [])

  const lista = renglones({ ...cola, respuestas })
  const enCurso = enviando || cola.enviando
  const hayPorEnviarSolo = cola.porEnviar - cola.conError > 0
  // Con la cuenta en pausa o la contraseña temporal, la base no recibe envíos.
  const ofreceEnviar = cola.enLinea && cola.porEnviar > 0 && !destinoAcceso
  const abreCentros = !destinoAcceso && Boolean(centroActivo)
  const noSalio = anuncio === NO_SALIO && cola.porEnviar > 0 && !enCurso
  const mensaje = cola.errorLectura ? NO_LEIDO : anuncio === NO_SALIO && !noSalio ? '' : (anuncio ?? '')

  const avisoVisible = cola.errorLectura || noSalio

  // SUPUESTO: el amarillo es lo que más conviene. Enviar, si se puede; quedarse, si salir deja algo sin
  // enviar o a medias, o si no hay señal para volver a entrar; y salir, cuando no hay nada que cuidar.
  const nadaQueCuidar = cola.contado && lista.length === 0 && cola.enLinea
  const principal = ofreceEnviar ? 'enviar' : nadaQueCuidar ? 'salir' : cola.contado || cola.errorLectura ? 'quedarme' : null

  async function enviar() {
    // Se marca con `aria-disabled` para que no pierda el foco: aquí se ignora el toque repetido.
    if (enCurso || saliendo) return
    setEnviando(true)
    setAnuncio('')
    try {
      await reintentarAhora()
    } catch {
      // Lo que no se pudo enviar sigue guardado; abajo se revisa qué quedó.
    }
    try {
      const quedo = await leerEstadoCola(db, personaId)
      setAnuncio(quedo.porEnviar > 0 ? NO_SALIO : resumen({ ...quedo, respuestas }))
    } catch {
      // Sin poder leer no se sabe qué quedó: la lectura en vivo muestra su propio aviso.
    } finally {
      setEnviando(false)
    }
  }

  function confirmar() {
    setSaliendo(true)
    salir().catch(() => setSaliendo(false))
  }

  function quedarme() {
    // «default»: es la primera pantalla que se abrió, no hay a dónde regresar.
    void (key === 'default' ? navigate('/') : navigate(-1))
  }

  return (
    <MarcoAcceso titulo="¿Quieres salir?">
      <div className="flex flex-col gap-4 text-lg leading-snug text-tinta">
        {cola.errorLectura ? null : !cola.contado ? (
          <p>Revisando lo guardado en tu celular…</p>
        ) : lista.length === 0 ? (
          <p>No tienes nada por enviar.</p>
        ) : (
          <ListaFilas fuerte>
            {lista.map((r) => (
              <FilaLista
                key={r.icono}
                icono={r.icono}
                titulo={r.texto}
                tono={r.icono === 'error' ? 'error' : 'normal'}
                {...((r.icono === 'error' || r.icono === 'capturar') && abreCentros && !saliendo ? { a: '/centros/pendientes', textoAccion: 'Revisar' } : null)}
              />
            ))}
          </ListaFilas>
        )}
        {hayPorEnviarSolo ? (
          <p>
            {destinoAcceso === '/cambiar-contrasena'
              ? 'Lo que falta por enviar se queda en este celular. Se envía cuando cambies tu contraseña.'
              : destinoAcceso
                ? 'Lo que falta por enviar se queda en este celular. Se envía cuando tu cuenta esté activa otra vez.'
                : 'Lo que falta por enviar se queda en este celular y se envía cuando vuelvas a entrar aquí.'}
          </p>
        ) : null}
        {cola.conError > 0 ? (
          <p>
            Lo que tiene error se queda guardado, pero no se envía solo:{' '}
            {abreCentros ? 'revísalo en «Por enviar»' : 'pide ayuda a tu responsable'}
            {ofreceEnviar ? ' o toca «Enviar ahora»' : ''}.
          </p>
        ) : null}
        {respuestas > 0 ? (
          <p>
            {respuestas === 1
              ? 'La respuesta se queda en este celular y no se envía sola. Para enviarla, vuelve a entrar aquí y abre su caso.'
              : 'Las respuestas se quedan en este celular y no se envían solas. Para enviarlas, vuelve a entrar aquí y abre sus casos.'}
          </p>
        ) : null}
        {/* Las regiones vivas están siempre: así se anuncia lo que aparece después. */}
        <div role="status" className={cola.enLinea ? 'sr-only' : undefined}>
          {!cola.enLinea ? (
            <Aviso tipo="atencion" icono="sinSenal">
              No tienes señal. Si sales, no podrás volver a entrar hasta tenerla.
            </Aviso>
          ) : null}
        </div>
        <div role="status" className={avisoVisible ? undefined : 'sr-only'}>
          {avisoVisible ? <Aviso tipo="atencion">{mensaje}</Aviso> : mensaje}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        {ofreceEnviar ? (
          <div ref={zonaEnviar}>
            <Boton
              ancho
              tamano="captura"
              className="aria-disabled:cursor-not-allowed"
              onClick={() => void enviar()}
              ocupado={enCurso}
              textoOcupado="Enviando…"
              aria-disabled={saliendo || undefined}
            >
              Enviar ahora
            </Boton>
          </div>
        ) : null}
        <Boton
          variante={principal === 'salir' ? 'primario' : 'secundario'}
          tamano="captura"
          ancho
          onClick={confirmar}
          ocupado={saliendo}
          textoOcupado="Saliendo…"
        >
          Salir
        </Boton>
        <div ref={zonaQuedarme}>
          <Boton variante={principal === 'quedarme' ? 'primario' : 'secundario'} tamano="captura" ancho onClick={quedarme} disabled={saliendo}>
            Quedarme
          </Boton>
        </div>
      </div>
    </MarcoAcceso>
  )
}
