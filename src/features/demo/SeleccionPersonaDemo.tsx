import { useState } from 'react'
import { Boton } from '../../components/Boton'
import { PERSONAS_DEMO, primerNombre, rolesYCentroDemo, type PersonaDemo } from '../../lib/demo/personas'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoError } from '../acceso/AvisoError'

/**
 * Entrada del modo demostración: una tarjeta por persona inventada con su rol, su centro y qué puede
 * hacer. Al elegirla entra con `signInWithPassword` igual que el formulario normal (la contraseña
 * común de demostración nunca se muestra) y la pantalla Entrar la manda a su espacio.
 */
export function SeleccionPersonaDemo() {
  const { cliente } = useSesion()
  const [entrandoComo, setEntrandoComo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function entrarComo(persona: PersonaDemo) {
    if (!cliente || entrandoComo) return
    setEntrandoComo(persona.id)
    setError(null)
    try {
      // Import dinámico: el cliente de demostración no entra en el paquete principal.
      const { CONTRASENA_DEMO } = await import('../../lib/demo/clienteDemo')
      const { error: errorAcceso } = await cliente.auth.signInWithPassword({ email: persona.email, password: CONTRASENA_DEMO })
      if (errorAcceso) setError(`No pudimos entrar como ${primerNombre(persona)}. Recarga la página e intenta de nuevo.`)
    } catch {
      setError(`No pudimos entrar como ${primerNombre(persona)}. Recarga la página e intenta de nuevo.`)
    } finally {
      setEntrandoComo(null)
    }
  }

  return (
    <section aria-labelledby="titulo-personas-demo" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-personas-demo" className="font-titulo text-2xl font-bold text-tinta">
          Elige con quién entrar
        </h2>
        <p className="text-base text-tinta-2">Cada persona tiene un rol distinto: verás la app como la ve ella.</p>
      </div>

      <AvisoError mensaje={error} />

      <ul className="flex flex-col gap-3">
        {PERSONAS_DEMO.map((persona) => {
          const idDescripcion = `persona-demo-${persona.id}`
          return (
            <li key={persona.id} className="flex flex-col gap-2 rounded-2xl bg-pulpa p-4 text-tinta">
              <div>
                <h3 className="font-titulo text-xl font-semibold">{persona.nombre}</h3>
                <p className="text-base font-semibold">{rolesYCentroDemo(persona)}</p>
              </div>
              {persona.mustChangePassword ? (
                <p className="inline-flex w-fit items-center rounded-full bg-yema px-3 py-0.5 text-base font-semibold text-yema-texto">
                  Nueva en la app
                </p>
              ) : null}
              <p id={idDescripcion} className="text-base">
                {persona.descripcion}
              </p>
              <Boton
                ancho
                onClick={() => void entrarComo(persona)}
                disabled={entrandoComo !== null}
                aria-describedby={idDescripcion}
              >
                {entrandoComo === persona.id ? 'Entrando…' : `Entrar como ${primerNombre(persona)}`}
              </Boton>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
