import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Boton } from '../../components/Boton'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoError } from './AvisoError'
import { CampoContrasena } from './CampoContrasena'
import { MENSAJES_ACCESO, mensajeErrorEntrar } from './erroresAcceso'
import { MarcoAcceso } from './MarcoAcceso'
import { normalizarUsuario } from './normalizarUsuario'

/** Ruta a la que se quería llegar antes de pedir el acceso (solo rutas internas). */
function rutaDeRegreso(estado: unknown): string {
  const desde = (estado as { desde?: unknown } | null)?.desde
  if (typeof desde === 'string' && desde.startsWith('/') && !desde.startsWith('//') && !['/entrar', '/salir'].includes(desde)) return desde
  return '/'
}

export function PantallaEntrar() {
  const { cliente, sesion } = useSesion()
  const location = useLocation()
  const [usuario, setUsuario] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [faltaUsuario, setFaltaUsuario] = useState(false)
  const [faltaContrasena, setFaltaContrasena] = useState(false)
  const [enviando, setEnviando] = useState(false)

  // Ya hay sesión: las guardas deciden a dónde va (cambio de contraseña, Centros o Mando).
  if (sesion) return <Navigate to={rutaDeRegreso(location.state)} replace />

  async function entrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const correo = normalizarUsuario(usuario)
    setFaltaUsuario(correo === '')
    setFaltaContrasena(contrasena === '')
    if (correo === '' || contrasena === '') {
      setError(null)
      return
    }
    if (!cliente) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError(MENSAJES_ACCESO.sinSenal)
      return
    }
    setEnviando(true)
    setError(null)
    try {
      const { error: errorAcceso } = await cliente.auth.signInWithPassword({ email: correo, password: contrasena })
      if (errorAcceso) setError(mensajeErrorEntrar(errorAcceso))
    } catch (e) {
      setError(mensajeErrorEntrar(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <MarcoAcceso titulo="Entrar">
      <form onSubmit={entrar} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="usuario" className="text-base font-semibold text-tinta">
            Correo o usuario
          </label>
          <input
            id="usuario"
            name="usuario"
            type="text"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            aria-invalid={faltaUsuario ? true : undefined}
            aria-describedby="usuario-ayuda"
            className={`min-h-12 w-full rounded-xl border-2 bg-white px-3 text-lg text-tinta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-boton ${
              faltaUsuario ? 'border-granate' : 'border-tinta-2'
            }`}
          />
          <p id="usuario-ayuda" className={`text-base ${faltaUsuario ? 'font-semibold text-granate' : 'text-tinta-2'}`}>
            {faltaUsuario ? 'Escribe tu correo o tu usuario.' : 'Si no tienes correo, escribe tu usuario, por ejemplo maria.veranda'}
          </p>
        </div>

        <CampoContrasena
          etiqueta="Contraseña"
          name="contrasena"
          autoComplete="current-password"
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          error={faltaContrasena ? 'Escribe tu contraseña.' : undefined}
        />

        <AvisoError mensaje={error} />

        <Boton type="submit" ancho tamano="captura" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </Boton>
      </form>

      <p className="text-base text-tinta-2">Si olvidaste tu contraseña, pídele una nueva a quien administra la app.</p>
    </MarcoAcceso>
  )
}
