// @vitest-environment node
/**
 * Administración de cuentas (RF-ACC-05) con el gemelo de la Edge Function `admin-usuarios`:
 * solo admin_app, contraseña temporal con cambio obligatorio, roles sin borrar y baja sin borrar.
 * Todo inventado (correos @ejemplo.test).
 */
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { generarContrasenaTemporal, normalizarUsuario, validarSolicitud } from '../supabase/functions/_shared/usuarios'
import { normalizarUsuario as normalizarEnEntrar } from '../src/features/acceso/normalizarUsuario'

const estado = (e: unknown) => (e as { context?: { status?: number } } | null)?.context?.status

let base: BaseDemo
let VER = ''

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: '2026-12-18' })
  VER = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'VER'`)).rows[0]!.id
})

afterAll(async () => {
  await base?.cerrar()
})

async function entrarComo(correo: string, contrasena = CONTRASENA_DEMO): Promise<ClienteDemo> {
  const email = PERSONAS_DEMO.find((x) => x.email.startsWith(correo))?.email ?? correo
  const cliente = crearClienteDemo({ obtenerBase: async () => base })
  const { error } = await cliente.auth.signInWithPassword({ email, password: contrasena })
  if (error) throw new Error(error.message)
  return cliente
}

describe('reglas compartidas', () => {
  it('el usuario sin @ se completa igual que en la pantalla Entrar', () => {
    for (const t of ['maria.veranda', ' Maria.Veranda ', 'ana@ejemplo.test']) expect(normalizarUsuario(t)).toBe(normalizarEnEntrar(t))
  })

  it('un rol de centro necesita centro; los roles de red pueden ir sin él', () => {
    expect(() => validarSolicitud({ accion: 'crear', usuario: 'x.y', nombre: 'Persona Prueba', membresias: [{ rol: 'campo', centro_id: null }] })).toThrow(/necesita un centro/)
    expect(validarSolicitud({ accion: 'crear', usuario: 'x.y', nombre: 'Persona Prueba', membresias: [{ rol: 'mvz', centro_id: null }] })).toMatchObject({
      usuario: 'x.y@equipo.grupomurlota.com',
    })
    expect(() => validarSolicitud({ accion: 'crear', usuario: 'x.y', nombre: 'P', membresias: [{ rol: 'cliente_admin', centro_id: null }] })).toThrow()
  })

  it('la contraseña temporal tiene 12 caracteres con minúscula, mayúscula y número', () => {
    for (let i = 0; i < 20; i += 1) {
      const c = generarContrasenaTemporal((b) => globalThis.crypto.getRandomValues(b))
      expect(c).toMatch(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z0-9]{12}$/)
    }
  })
})

describe('admin-usuarios en el modo demostración', () => {
  it('quien no es admin_app recibe 403 y no se crea nada', async () => {
    const graciela = await entrarComo('graciela.montiel')
    const { data, error } = await graciela.functions.invoke('admin-usuarios', {
      body: { accion: 'crear', usuario: 'nadie.prueba@ejemplo.test', nombre: 'Nadie Prueba', membresias: [{ rol: 'campo', centro_id: VER }] },
    })
    expect(data).toBeNull()
    expect(estado(error)).toBe(403)
    expect((await base.db.query(`select 1 from auth.users where email = 'nadie.prueba@ejemplo.test'`)).rows).toHaveLength(0)
  })

  it('admin_app crea la cuenta; la persona entra con la temporal y debe cambiarla', async () => {
    const ernesto = await entrarComo('ernesto.salinas')
    const { data, error } = await ernesto.functions.invoke('admin-usuarios', {
      body: { accion: 'crear', usuario: 'rosa.prueba@ejemplo.test', nombre: 'Rosa Prueba Inventada', membresias: [{ rol: 'campo', centro_id: VER }] },
    })
    expect(error).toBeNull()
    const r = data as { persona_id: string; contrasena_temporal: string }
    const rosa = await entrarComo('rosa.prueba@ejemplo.test', r.contrasena_temporal)
    const { data: sesion } = await rosa.auth.getSession()
    expect(sesion.session?.user.app_metadata?.must_change_password).toBe(true)
    const m = await base.db.query<{ rol: string; centro_id: string }>('select rol::text, centro_id from public.membresias where persona_id = $1', [r.persona_id])
    expect(m.rows).toEqual([{ rol: 'campo', centro_id: VER }])
    // Repetir el alta no duplica.
    const otra = await ernesto.functions.invoke('admin-usuarios', {
      body: { accion: 'crear', usuario: 'rosa.prueba@ejemplo.test', nombre: 'Rosa Prueba Inventada', membresias: [{ rol: 'campo', centro_id: VER }] },
    })
    expect(estado(otra.error)).toBe(409)
  })

  it('cambiar roles cierra la membresía anterior sin borrarla; desactivar no borra a la persona', async () => {
    const ernesto = await entrarComo('ernesto.salinas')
    const persona = (await base.db.query<{ id: string }>(`select id from auth.users where email = 'rosa.prueba@ejemplo.test'`)).rows[0]!.id
    const cambio = await ernesto.functions.invoke('admin-usuarios', {
      body: { accion: 'membresias', persona_id: persona, membresias: [{ rol: 'responsable_centro', centro_id: VER }] },
    })
    expect(cambio.error).toBeNull()
    const m = await base.db.query<{ rol: string; vigente: boolean }>(
      `select rol::text, (hasta is null or hasta >= public.hoy_mx()) as vigente from public.membresias where persona_id = $1 order by rol`,
      [persona],
    )
    expect(m.rows).toEqual([
      { rol: 'campo', vigente: false },
      { rol: 'responsable_centro', vigente: true },
    ])
    expect((await ernesto.functions.invoke('admin-usuarios', { body: { accion: 'desactivar', persona_id: persona } })).error).toBeNull()
    const p = await base.db.query<{ activa: boolean }>('select activa from public.personas where id = $1', [persona])
    expect(p.rows).toEqual([{ activa: false }])
  })

  it('las reglas por fila siguen mandando: admin_app sin Dirección no da el rol de Dirección', async () => {
    const ernesto = await entrarComo('ernesto.salinas')
    const persona = (await base.db.query<{ id: string }>(`select id from auth.users where email = 'rosa.prueba@ejemplo.test'`)).rows[0]!.id
    const { error } = await ernesto.functions.invoke('admin-usuarios', {
      body: { accion: 'membresias', persona_id: persona, membresias: [{ rol: 'direccion', centro_id: null }] },
    })
    expect(estado(error)).toBe(403)
    const m = await base.db.query(`select 1 from public.membresias where persona_id = $1 and rol = 'direccion'`, [persona])
    expect(m.rows).toHaveLength(0)
  })

  it('admin_app sin Dirección no restablece la contraseña de Dirección ni deja cuentas a medias', async () => {
    const ernesto = await entrarComo('ernesto.salinas')
    const direccion = (await base.db.query<{ id: string; clave: string }>(
      `select u.id, u.encrypted_password as clave from auth.users u join public.membresias m on m.persona_id = u.id where m.rol = 'direccion' and m.hasta is null limit 1`,
    )).rows[0]!
    const r = await ernesto.functions.invoke('admin-usuarios', { body: { accion: 'restablecer', persona_id: direccion.id } })
    expect(r.data).toBeNull()
    expect(estado(r.error)).toBe(403)
    expect((await base.db.query('select encrypted_password as clave from auth.users where id = $1', [direccion.id])).rows).toEqual([{ clave: direccion.clave }])

    const alta = await ernesto.functions.invoke('admin-usuarios', {
      body: { accion: 'crear', usuario: 'jefa.prueba@ejemplo.test', nombre: 'Jefa Prueba Inventada', membresias: [{ rol: 'direccion', centro_id: null }] },
    })
    expect(estado(alta.error)).toBe(403)
    expect((await base.db.query(`select 1 from auth.users where email = 'jefa.prueba@ejemplo.test'`)).rows).toHaveLength(0)
  })

  it('la auditoría guarda quién dio el rol', async () => {
    const ernestoId = (await base.db.query<{ id: string }>(`select id from auth.users where email like 'ernesto.salinas%'`)).rows[0]!.id
    const persona = (await base.db.query<{ id: string }>(`select id from auth.users where email = 'rosa.prueba@ejemplo.test'`)).rows[0]!.id
    const r = await base.db.query<{ n: number }>(
      `select count(*)::int as n from public.auditoria where tabla = 'public.membresias' and persona_id = $1 and (despues ->> 'persona_id') = $2`,
      [ernestoId, persona],
    )
    expect(r.rows[0]!.n).toBeGreaterThan(0)
  })

  it('nadie se desactiva a sí mismo', async () => {
    const ernesto = await entrarComo('ernesto.salinas')
    const yo = (await ernesto.auth.getSession()).data.session!.user.id
    const { error } = await ernesto.functions.invoke('admin-usuarios', { body: { accion: 'desactivar', persona_id: yo } })
    expect(estado(error)).toBe(400)
  })
})
