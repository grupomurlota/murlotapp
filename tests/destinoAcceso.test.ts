import { destinoDeAcceso } from '../src/lib/supabase/destinoAcceso'

const base = { estado: 'activa' as string | null, marcaEnToken: false, personaActiva: true as boolean | null, usandoCopiaConRoles: false }

describe('A qué pantalla de acceso va la persona', () => {
  it.each([
    [{}, null],
    [{ estado: 'contrasena_temporal' }, '/cambiar-contrasena'],
    [{ estado: 'desactivada', marcaEnToken: true, personaActiva: false }, '/sin-acceso'],
    [{ estado: 'invitada' }, '/sin-acceso'],
    [{ estado: 'sin_persona' }, null], // lo resuelven los roles
    [{ marcaEnToken: true }, null], // la base ya dice que la cambió
    [{ estado: null, marcaEnToken: true }, '/cambiar-contrasena'],
    [{ estado: null, marcaEnToken: true, usandoCopiaConRoles: true }, null], // sin señal, con lo guardado
    [{ estado: null, personaActiva: false }, '/sin-acceso'],
    [{ estado: null, marcaEnToken: true, personaActiva: false }, '/sin-acceso'],
    [{ estado: null, personaActiva: null }, null],
    [{ personaActiva: false }, '/sin-acceso'],
    [{ estado: 'contrasena_temporal', personaActiva: false }, '/cambiar-contrasena'], // la copia puede ser vieja
  ])('%o → %s', (cambios, destino) => {
    expect(destinoDeAcceso({ ...base, ...cambios })).toBe(destino)
  })
})
