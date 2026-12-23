import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Boton } from '../../components/Boton'
import { RUTAS_DE_ACCESO } from '../../lib/supabase/destinoAcceso'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { useModoDemo } from '../demo/contextoDemo'
import { SeleccionPersonaDemo } from '../demo/SeleccionPersonaDemo'
import { AvisoError } from './AvisoError'
import { CampoContrasena } from './CampoContrasena'
import { MENSAJES_ACCESO, mensajeErrorEntrar } from './erroresAcceso'
import { MarcoAcceso } from './MarcoAcceso'
import { normalizarUsuario } from './normalizarUsuario'

/** Ruta a la que se quería llegar antes de pedir el acceso (solo rutas internas). */
function rutaDeRegreso(estado: unknown): string {
  const desde = (estado as { desde?: unknown } | null)?.desde
  if (typeof desde === 'string' && desde.startsWith('/') && !desde.startsWith('//') && !RUTAS_DE_ACCESO.includes(desde)) return desde
  return '/'
}

export function PantallaEntrar() {
  const { cliente, sesion } = useSesion()
  const modoDemo = useModoDemo()
  const location = useLocation()
  const [usuario, setUsuario] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [faltaUsuario, setFaltaUsuario] = useState(false)
  const [faltaContrasena, setFaltaContrasena] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)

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
    // En modo demostración la base es local: se entra aunque no haya señal.
    if (!modoDemo && typeof navigator !== 'undefined' && navigator.onLine === false) {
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

  const formulario = (
    <>
      <form onSubmit={entrar} onChange={() => setTocado(true)} noValidate className="flex flex-col gap-5">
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
    </>
  )

  if (!modoDemo) return <MarcoAcceso titulo="Entrar">{formulario}</MarcoAcceso>

  // Modo demostración: primero la selección de persona; el formulario normal queda plegado debajo.
  return (
    <MarcoAcceso titulo="Entrar">
      <SeleccionPersonaDemo />
      <details className="rounded-2xl border-2 border-pulpa p-3">
        <summary className="flex min-h-12 cursor-pointer items-center rounded-xl px-2 text-base font-semibold text-boton focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta">
          Entrar con correo y contraseña
        </summary>
        <div className="mt-4 flex flex-col gap-6">{formulario}</div>
      </details>
    </MarcoAcceso>
  )
}
