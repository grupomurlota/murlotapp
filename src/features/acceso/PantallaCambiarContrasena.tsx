import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { RUTAS_DE_ACCESO } from '../../lib/supabase/destinoAcceso'
import { rutaInicio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisoError } from './AvisoError'
import { AvisoPantalla } from './AvisoPantalla'
import { CampoContrasena } from './CampoContrasena'
import { fechaYHora } from '../centros/formatoHora'
import { MENSAJES_CONTRASENA, esErrorDeRed, mensajeErrorContrasena } from './erroresAcceso'
import { MarcoAcceso } from './MarcoAcceso'

export const LONGITUD_MINIMA_CONTRASENA = 10

/** Mientras se guarda no se puede dejar la pantalla, pero solo este tiempo: con mala señal nadie se queda atrapado. */
const ESPERA_PARA_DEJAR_MS = 8_000

/** La sesión guardada en el celular ya no es la de quien está cambiando su contraseña. */
class SesionCerrada extends Error {}

/** Pantalla desde la que se abrió el cambio voluntario (Más o el menú del Mando). Solo rutas internas. */
function rutaDeOrigen(estado: unknown): string | null {
  const desde = (estado as { desde?: unknown } | null)?.desde
  if (typeof desde === 'string' && desde.startsWith('/') && !desde.startsWith('//') && !RUTAS_DE_ACCESO.includes(desde)) {
    return desde
  }
  return null
}

/**
 * Cambio de contraseña. Obligatorio mientras la contraseña sea temporal (`mustChangePassword`).
 * Pasos: updateUser → rpc('marcar_contrasena_cambiada') → refreshSession → revisar el acceso, que
 * trae los roles que la base no mostraba con la contraseña temporal.
 * Si no se puede renovar la sesión, igual se revisa el acceso: el estado y los permisos los decide la base,
 * no el token.
 * Antes de cada paso se revisa que siga dentro la misma persona: supabase-js usa la sesión que encuentre
 * guardada en ese momento.
 * Una contraseña temporal vencida ya no se puede cambiar: hay que pedir otra.
 */
export function PantallaCambiarContrasena() {
  const { cliente, sesion, mustChangePassword, estadoAcceso, refrescarSesion, revisarAcceso, roles } = useSesion()
  const location = useLocation()
  // Cambio voluntario: «Volver» regresa a donde estaba (la app instalada no tiene botón de atrás).
  const rutaVolver = rutaDeOrigen(location.state) ?? rutaInicio(roles)
  const [nueva, setNueva] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [errorNueva, setErrorNueva] = useState<string | undefined>()
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const [tarda, setTarda] = useState(false)
  // Si la contraseña ya se guardó pero falló la marca, el reintento no la vuelve a enviar.
  const [contrasenaGuardada, setContrasenaGuardada] = useState(false)
  // Un intento se quedó sin respuesta: pudo guardarse aunque aquí no se supiera.
  const quizaGuardada = useRef(false)
  const [listo, setListo] = useState(false)
  // La base dijo al guardar que la temporal venció (MU002). Se recuerda la fecha de esa temporal: si
  // después ponen otra, el formulario vuelve.
  const [vencidaAl, setVencidaAl] = useState<string | null | undefined>(undefined)
  const venceEn = estadoAcceso?.contrasena_vence_en ?? null
  const vence = fechaYHora(venceEn)
  const temporalVencida = vencidaAl === venceEn || (mustChangePassword && estadoAcceso?.contrasena_vencida === true)

  useEffect(() => {
    if (!enviando) return
    const reloj = setTimeout(() => setTarda(true), ESPERA_PARA_DEJAR_MS)
    return () => clearTimeout(reloj)
  }, [enviando])

  if (listo && !mustChangePassword) return <Navigate to={rutaDeOrigen(location.state) ?? '/'} replace />

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const corta = !contrasenaGuardada && nueva.length < LONGITUD_MINIMA_CONTRASENA
    const distinta = !contrasenaGuardada && nueva !== confirmacion
    setErrorNueva(corta ? MENSAJES_CONTRASENA.corta : undefined)
    setErrorConfirmacion(!corta && distinta ? MENSAJES_CONTRASENA.noCoinciden : undefined)
    if (corta || distinta || !cliente) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError(MENSAJES_CONTRASENA.sinSenal)
      return
    }
    const uid = sesion?.user.id
    // `getSession` renueva el token si hace falta; así el paso que sigue sale de inmediato y con su sesión.
    const revisarQueSigueDentro = async () => {
      const { data, error: errorSesion } = await cliente.auth.getSession()
      if (errorSesion) throw errorSesion
      if (data.session === null || data.session.user.id !== uid) throw new SesionCerrada()
    }
    setEnviando(true)
    setTarda(false)
    setError(null)
    setListo(false)
    try {
      if (!contrasenaGuardada) {
        await revisarQueSigueDentro()
        const { error: errorUsuario } = await cliente.auth.updateUser({ password: nueva })
        if (errorUsuario) {
          if (esErrorDeRed(errorUsuario)) quizaGuardada.current = true
          // Es la misma que ya tiene: el intento anterior sí llegó. Si fuera la temporal, la base no
          // acepta la marca (MU001) y se vuelve a pedir.
          if (!(quizaGuardada.current && errorUsuario.code === 'same_password')) throw errorUsuario
        }
        setContrasenaGuardada(true)
      }
      await revisarQueSigueDentro()
      const { error: errorMarca } = await cliente.rpc('marcar_contrasena_cambiada')
      if (errorMarca) throw errorMarca
      await revisarQueSigueDentro()
      await refrescarSesion().catch(() => undefined)
      await revisarQueSigueDentro()
      await revisarAcceso()
      setListo(true)
    } catch (e) {
      // La base dice que la contraseña sigue siendo la temporal: hay que volver a escribirla.
      const codigo = (e as { code?: unknown } | null)?.code
      if (codigo === 'MU001' || codigo === 'MU002') setContrasenaGuardada(false)
      if (codigo === 'MU002') setVencidaAl(venceEn)
      setError(e instanceof SesionCerrada ? MENSAJES_CONTRASENA.sesionCerrada : mensajeErrorContrasena(e))
    } finally {
      setEnviando(false)
    }
  }

  if (temporalVencida) {
    return (
      <MarcoAcceso titulo="Pide otra contraseña temporal">
        <div role="alert">
          <AvisoPantalla
            mensaje={MENSAJES_CONTRASENA.temporalVencida}
            detalle="Cuando la tengas, sal y vuelve a entrar con ella. Lo que ya guardaste sigue en tu celular."
          />
        </div>
        <EnlaceBoton to="/salir" variante="secundario" ancho>
          Salir
        </EnlaceBoton>
      </MarcoAcceso>
    )
  }

  // Ya se guardó, pero la revisión no llegó: la app todavía cree que la contraseña es la temporal.
  const mensaje = error ?? (listo ? MENSAJES_CONTRASENA.sinRevisar : null)
  const sinDejar = enviando && !tarda
  const propsEnlace = {
    variante: 'secundario',
    ancho: true,
    className: 'aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
    'aria-disabled': sinDejar || undefined,
    onClick: (evento: MouseEvent) => {
      if (sinDejar) evento.preventDefault()
    },
  } as const

  return (
    <MarcoAcceso titulo={mustChangePassword ? 'Cambia tu contraseña' : 'Cambiar contraseña'}>
      <p className="text-base text-tinta">
        {mustChangePassword
          ? 'Tu contraseña es temporal. Elige una nueva que solo tú conozcas.'
          : 'Elige una contraseña nueva que solo tú conozcas.'}
      </p>
      {mustChangePassword && vence ? <p className="text-base font-semibold text-tinta">Cámbiala antes del {vence}.</p> : null}
      <form onSubmit={guardar} onChange={() => setTocado(true)} noValidate className="flex flex-col gap-5">
        {contrasenaGuardada ? (
          <p className="rounded-xl bg-verde-huevo p-3 text-base font-semibold text-tinta">
            Tu contraseña nueva ya quedó guardada. Toca «Guardar contraseña» para terminar.
          </p>
        ) : (
          <>
            <CampoContrasena
              etiqueta="Contraseña nueva"
              name="nueva"
              autoComplete="new-password"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
              ayuda={`Mínimo ${LONGITUD_MINIMA_CONTRASENA} caracteres.`}
              error={errorNueva}
            />
            <CampoContrasena
              etiqueta="Escríbela otra vez"
              name="confirmacion"
              autoComplete="new-password"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              error={errorConfirmacion}
            />
          </>
        )}

        <AvisoError mensaje={mensaje} />

        <Boton type="submit" ancho tamano="captura" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </Boton>
      </form>
      <p role="status" className={enviando && tarda ? 'text-base text-tinta' : 'sr-only'}>
        {enviando && tarda ? (mustChangePassword ? MENSAJES_CONTRASENA.tardaTemporal : MENSAJES_CONTRASENA.tarda) : ''}
      </p>
      {mustChangePassword ? (
        // Contraseña temporal: no hay a dónde volver hasta cambiarla; solo se puede salir.
        <EnlaceBoton to="/salir" {...propsEnlace}>
          Salir
        </EnlaceBoton>
      ) : (
        <EnlaceBoton to={rutaVolver} {...propsEnlace}>
          Volver
        </EnlaceBoton>
      )}
    </MarcoAcceso>
  )
}
