import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { rutaInicio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoError } from './AvisoError'
import { CampoContrasena } from './CampoContrasena'
import { MENSAJES_CONTRASENA, mensajeErrorContrasena } from './erroresAcceso'
import { MarcoAcceso } from './MarcoAcceso'

export const LONGITUD_MINIMA_CONTRASENA = 10

/** Pantalla desde la que se abrió el cambio voluntario (Más o el menú del Mando). Solo rutas internas. */
function rutaDeOrigen(estado: unknown): string | null {
  const desde = (estado as { desde?: unknown } | null)?.desde
  if (typeof desde === 'string' && desde.startsWith('/') && !desde.startsWith('//') && !['/cambiar-contrasena', '/salir', '/entrar'].includes(desde)) {
    return desde
  }
  return null
}

/**
 * Cambio de contraseña. Obligatorio en el primer acceso (`app_metadata.must_change_password`).
 * Pasos: updateUser → rpc('marcar_contrasena_cambiada') → refreshSession.
 */
export function PantallaCambiarContrasena() {
  const { cliente, mustChangePassword, refrescarSesion, roles } = useSesion()
  const location = useLocation()
  // Cambio voluntario: «Volver» regresa a donde estaba (la app instalada no tiene botón de atrás).
  const rutaVolver = rutaDeOrigen(location.state) ?? rutaInicio(roles)
  const [nueva, setNueva] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [errorNueva, setErrorNueva] = useState<string | undefined>()
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // Si la contraseña ya se guardó pero falló la marca, el reintento no la vuelve a enviar.
  const [contrasenaGuardada, setContrasenaGuardada] = useState(false)
  const [listo, setListo] = useState(false)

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
    setEnviando(true)
    setError(null)
    try {
      if (!contrasenaGuardada) {
        const { error: errorUsuario } = await cliente.auth.updateUser({ password: nueva })
        if (errorUsuario) throw errorUsuario
        setContrasenaGuardada(true)
      }
      const { error: errorMarca } = await cliente.rpc('marcar_contrasena_cambiada')
      if (errorMarca) throw errorMarca
      await refrescarSesion()
      setListo(true)
    } catch (e) {
      // La base dice que la contraseña sigue siendo la temporal: hay que volver a escribirla.
      if ((e as { code?: unknown } | null)?.code === 'MU001') setContrasenaGuardada(false)
      setError(mensajeErrorContrasena(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <MarcoAcceso titulo={mustChangePassword ? 'Cambia tu contraseña' : 'Cambiar contraseña'}>
      <p className="text-base text-tinta">
        {mustChangePassword
          ? 'Es tu primer acceso. Elige una contraseña nueva que solo tú conozcas.'
          : 'Elige una contraseña nueva que solo tú conozcas.'}
      </p>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-5">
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

        <AvisoError mensaje={error} />

        <Boton type="submit" ancho tamano="captura" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </Boton>
      </form>
      {mustChangePassword ? (
        // Primer acceso: no hay a dónde volver hasta cambiarla; solo se puede salir.
        <EnlaceBoton to="/salir" variante="secundario" ancho>
          Salir
        </EnlaceBoton>
      ) : (
        <EnlaceBoton to={rutaVolver} variante="secundario" ancho>
          Volver
        </EnlaceBoton>
      )}
    </MarcoAcceso>
  )
}
