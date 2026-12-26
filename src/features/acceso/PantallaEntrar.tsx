import { useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Icono } from '../../components/Icono'
import { RUTAS_DE_ACCESO } from '../../lib/supabase/destinoAcceso'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { EnlaceInstalar } from '../ayuda/EnlaceInstalar'
import { useModoDemo } from '../demo/contextoDemo'
import { SeleccionPersonaDemo } from '../demo/SeleccionPersonaDemo'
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

/** La usan el equipo y los clientes, y todavía no se sabe quién es: los textos van sin «tú» ni «usted». */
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
  const campoUsuario = useRef<HTMLInputElement>(null)
  const campoContrasena = useRef<HTMLInputElement>(null)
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
      // El foco va al primer campo que falta; con el foco, el lector de pantalla lee su mensaje.
      const primero = correo === '' ? campoUsuario : campoContrasena
      primero.current?.focus()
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
      <form onSubmit={entrar} onChange={() => setTocado(true)} noValidate className="flex flex-col gap-4">
        <CampoTexto
          ref={campoUsuario}
          id="usuario"
          name="usuario"
          etiqueta="Correo o usuario"
          obligatorio
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          ayuda="El usuario del equipo se ve así: maria.veranda"
          valor={usuario}
          onCambio={(valor) => {
            setUsuario(valor)
            setFaltaUsuario(false)
          }}
          errores={faltaUsuario ? ['Falta el correo o el usuario.'] : []}
        />

        <CampoContrasena
          ref={campoContrasena}
          etiqueta="Contraseña"
          name="contrasena"
          autoComplete="current-password"
          value={contrasena}
          onChange={(e) => {
            setContrasena(e.target.value)
            setFaltaContrasena(false)
          }}
          error={faltaContrasena ? 'Falta la contraseña.' : undefined}
        />

        {error ? (
          <Aviso tipo="error" icono={error === MENSAJES_ACCESO.sinSenal ? 'sinSenal' : undefined}>
            {error}
          </Aviso>
        ) : null}

        <Boton type="submit" ancho tamano="captura" className="mt-1" ocupado={enviando} textoOcupado="Entrando…">
          Entrar
          <Icono nombre="siguiente" />
        </Boton>
      </form>

      <p className="text-base text-tinta-2">
        Las cuentas las crea quien administra la app. Si se olvidó la contraseña, hay que pedir una nueva: el equipo, a quien administra la app; los
        clientes, a su contacto en Grupo Murlota.
      </p>
    </>
  )

  return (
    <MarcoAcceso titulo="Entrar a MurlotApp" foto>
      {modoDemo ? (
        // Modo demostración: primero la selección de persona; el formulario normal queda plegado debajo.
        <>
          <SeleccionPersonaDemo />
          <details className="group border-y-2 border-linea">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-lg font-bold text-tinta hover:bg-pulpa/40 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-tinta [&::-webkit-details-marker]:hidden">
              Entrar con correo y contraseña
              <Icono nombre="flecha" className="size-5 shrink-0 text-noche transition-transform group-open:rotate-90" />
            </summary>
            <div className="flex flex-col gap-5 pt-2 pb-6">{formulario}</div>
          </details>
        </>
      ) : (
        formulario
      )}
      <EnlaceInstalar />
    </MarcoAcceso>
  )
}
