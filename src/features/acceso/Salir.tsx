import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Boton } from '../../components/Boton'
import { Icono, type NombreIcono } from '../../components/Icono'
import { db } from '../../lib/offline/db'
import { detenerSincronizacion, reintentarAhora } from '../../lib/offline/sincronizar'
import { leerEstadoCola, useEstadoCola, type EstadoCola } from '../../lib/offline/useEstadoCola'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { MarcoAcceso } from './MarcoAcceso'

type Conteo = Pick<EstadoCola, 'porEnviar' | 'conError' | 'borradores'>

const NO_SALIO = 'No se pudo enviar todo. Sigue guardado en tu celular.'
const NO_LEIDO = 'No pudimos revisar lo guardado en tu celular. Salir no lo borra.'

interface Renglon {
  icono: NombreIcono
  texto: string
}

/** Lo guardado que se muestra, en singular o plural. «Por enviar» no incluye lo que tiene error. */
function renglones({ porEnviar, conError, borradores }: Conteo): Renglon[] {
  const sinError = porEnviar - conError
  const lista: Renglon[] = []
  if (sinError > 0) lista.push({ icono: 'pendiente', texto: `${sinError} por enviar` })
  if (conError > 0) lista.push({ icono: 'alertas', texto: `${conError} con error` })
  if (borradores > 0) lista.push({ icono: 'capturar', texto: `${borradores} ${borradores === 1 ? 'borrador' : 'borradores'}` })
  return lista
}

/** Lo mismo en una sola frase, para anunciarlo a los lectores de pantalla. */
function resumen(conteo: Conteo): string {
  const textos = renglones(conteo).map((r) => r.texto)
  return textos.length > 0 ? `Guardado en tu celular: ${textos.join(', ')}.` : 'Revisado: no tienes nada pendiente.'
}

/**
 * Antes de cerrar la sesión en este celular muestra lo que sigue guardado de la persona y pide
 * confirmación. Salir no borra nada; al quedar sin sesión, la guarda lleva a /entrar.
 */
export function Salir() {
  const { sesion, salir, destinoAcceso, centroActivo } = useSesion()
  const navigate = useNavigate()
  const { key } = useLocation()
  const personaId = sesion?.user?.id ?? null
  const cola = useEstadoCola(personaId)
  const [saliendo, setSaliendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  // Lo último que se anuncia: el primer conteo y cómo terminó «Enviar ahora»; no cada cambio.
  const [anuncio, setAnuncio] = useState<string | null>(null)
  if (anuncio === null && cola.contado) setAnuncio(resumen(cola))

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

  const lista = renglones(cola)
  const enCurso = enviando || cola.enviando
  const hayPorEnviarSolo = cola.porEnviar - cola.conError > 0
  // Con la cuenta en pausa o la contraseña temporal, la base no recibe envíos.
  const ofreceEnviar = cola.enLinea && cola.porEnviar > 0 && !destinoAcceso
  const abreCentros = !destinoAcceso && Boolean(centroActivo)
  const noSalio = anuncio === NO_SALIO && cola.porEnviar > 0 && !enCurso
  const mensaje = cola.errorLectura ? NO_LEIDO : anuncio === NO_SALIO && !noSalio ? '' : (anuncio ?? '')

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
      setAnuncio(quedo.porEnviar > 0 ? NO_SALIO : resumen(quedo))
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
      <div className="text-tinta">
        {cola.errorLectura ? null : !cola.contado ? (
          <p className="text-base">Revisando lo guardado en tu celular…</p>
        ) : lista.length === 0 ? (
          <p className="text-base">No tienes nada pendiente.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {lista.map((r) => (
              <li key={r.icono} className="flex items-center gap-2 text-lg font-semibold">
                <Icono nombre={r.icono} className="size-6 shrink-0" />
                <span>{r.texto}</span>
              </li>
            ))}
          </ul>
        )}
        {hayPorEnviarSolo ? (
          <p className="mt-3 text-base">
            {destinoAcceso === '/cambiar-contrasena'
              ? 'Se quedan guardadas en este celular. Se envían cuando cambies tu contraseña.'
              : destinoAcceso
                ? 'Se quedan guardadas en este celular. Se envían cuando tu cuenta esté activa otra vez.'
                : 'Se quedan guardadas en este celular y se envían cuando vuelvas a entrar aquí.'}
          </p>
        ) : null}
        {cola.conError > 0 ? (
          <p className="mt-3 text-base">
            Lo que tiene error se queda guardado, pero no se envía solo:{' '}
            {abreCentros ? 'revísalo en Pendientes por enviar' : 'pide ayuda a tu responsable'}
            {ofreceEnviar ? ' o toca «Enviar ahora»' : ''}.
          </p>
        ) : null}
        {/* Las regiones vivas están siempre: así se anuncia lo que aparece después. */}
        <div role="status">
          {!cola.enLinea ? (
            <p className="mt-3 text-base font-semibold">No tienes señal. Si sales, no podrás volver a entrar hasta tenerla.</p>
          ) : null}
        </div>
        <p role="status" className={cola.errorLectura || noSalio ? 'mt-3 text-base font-semibold' : 'sr-only'}>
          {mensaje}
        </p>
      </div>
      <div className="flex flex-col gap-3">
        {ofreceEnviar ? (
          <div ref={zonaEnviar}>
            <Boton
              ancho
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
              onClick={() => void enviar()}
              aria-disabled={enCurso || saliendo}
            >
              {enCurso ? 'Enviando…' : 'Enviar ahora'}
            </Boton>
          </div>
        ) : null}
        <Boton variante="peligro" ancho onClick={confirmar} disabled={saliendo}>
          {saliendo ? 'Saliendo…' : 'Salir'}
        </Boton>
        <div ref={zonaQuedarme}>
          <Boton variante="secundario" ancho onClick={quedarme} disabled={saliendo}>
            Quedarme
          </Boton>
        </div>
      </div>
    </MarcoAcceso>
  )
}
