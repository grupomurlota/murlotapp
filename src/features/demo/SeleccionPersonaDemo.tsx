import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Giro } from '../../components/Giro'
import { PERSONAS_DEMO, primerNombre, rolesYCentroDemo, type PersonaDemo } from '../../lib/demo/personas'
import { useSesion } from '../../lib/supabase/sesionContexto'

/**
 * Entrada del modo demostración: un renglón por persona inventada con su rol, su centro y qué puede
 * hacer. Al elegirla entra con `signInWithPassword` igual que el formulario normal (la contraseña
 * común de demostración nunca se muestra) y la pantalla Entrar la manda a su espacio.
 */
export function SeleccionPersonaDemo() {
  const { cliente } = useSesion()
  const [entrandoComo, setEntrandoComo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const eligio = PERSONAS_DEMO.find((p) => p.id === entrandoComo)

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
      <div className="flex flex-col gap-1">
        <h2 id="titulo-personas-demo" className="text-2xl">
          Elige con quién entrar
        </h2>
        <p className="text-lg leading-snug text-tinta-2">Cada persona tiene un rol distinto: verás la app como la ve ella.</p>
      </div>

      {error ? <Aviso tipo="error">{error}</Aviso> : null}
      {/* La región está siempre: así se anuncia que está entrando. */}
      <p role="status" className="sr-only">
        {eligio ? `Entrando como ${primerNombre(eligio)}. La primera vez tarda un poco.` : ''}
      </p>

      <ListaFilas fuerte>
        {PERSONAS_DEMO.map((persona) => (
          <FilaLista
            key={persona.id}
            alTocar={() => void entrarComo(persona)}
            verbo="Entrar como"
            titulo={persona.nombre}
            detalle={<span className="font-semibold text-tinta">{rolesYCentroDemo(persona)}</span>}
            masDetalle={
              entrandoComo === persona.id ? (
                <span className="flex items-center gap-2 font-bold text-noche">
                  <Giro />
                  Entrando… La primera vez tarda un poco.
                </span>
              ) : (
                persona.descripcion
              )
            }
          />
        ))}
      </ListaFilas>
    </section>
  )
}
