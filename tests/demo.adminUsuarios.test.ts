// @vitest-environment node
/**
 * Administración de cuentas (RF-ACC-05) con el gemelo de la Edge Function `admin-usuarios`:
 * solo admin_app, contraseña temporal con cambio obligatorio, roles sin borrar y baja sin borrar.
 * Todo inventado (correos @ejemplo.test).
 */
import { vi } from 'vitest'
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { generarContrasenaTemporal, normalizarUsuario, SIN_ALTA_DE_CLIENTES, validarSolicitud } from '../supabase/functions/_shared/usuarios'
import { normalizarUsuario as normalizarEnEntrar } from '../src/features/acceso/normalizarUsuario'

const estado = (e: unknown) => (e as { context?: { status?: number } } | null)?.context?.status
const mensaje = async (e: unknown) => ((await (e as { context: Response }).context.json()) as { error: string }).error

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

  it('la cuenta de un cliente lleva su correo completo, su organización y un rol de cliente', () => {
    const buena = { accion: 'crear_cliente', usuario: ' Rosa@Ejemplo.test ', nombre: ' Rosa  Prueba ', organizacion_id: '00000000-0000-4000-8000-0000000000b1', rol: 'cliente_admin' }
    expect(validarSolicitud(buena)).toEqual({ ...buena, usuario: 'rosa@ejemplo.test', nombre: 'Rosa Prueba' })
    for (const usuario of ['rosa.prueba', 'rosa@equipo.grupomurlota.com', 'rosa@EQUIPO.grupomurlota.com', 'rosa@equipo.grupomurlota.com.', '']) {
      expect(() => validarSolicitud({ ...buena, usuario }), usuario).toThrow(/correo completo/)
    }
    for (const mala of [{ organizacion_id: null }, { rol: 'direccion' }, { rol: undefined }, { nombre: 'P' }]) {
      expect(() => validarSolicitud({ ...buena, ...mala }), JSON.stringify(mala)).toThrow()
    }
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
      body: { accion: 'membresias', persona_id: persona, mostradas: [{ rol: 'campo', centro_id: VER }], membresias: [{ rol: 'responsable_centro', centro_id: VER }] },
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
      body: { accion: 'membresias', persona_id: persona, mostradas: [{ rol: 'responsable_centro', centro_id: VER }], membresias: [{ rol: 'direccion', centro_id: null }] },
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

describe('la base decide quién administra cada cuenta', () => {
  let ernesto: ClienteDemo
  let ernestoId = ''
  let lucia = ''
  let CDMX = ''
  let rosa = ''
  let altas = 0
  const direccionRed = { rol: 'direccion', centro_id: null }
  let campoVer = { rol: 'campo', centro_id: '' }
  let logisticaCdmx = { rol: 'logistica', centro_id: '' }

  const invocar = (cliente: ClienteDemo, body: Record<string, unknown>) => cliente.functions.invoke('admin-usuarios', { body })
  const alta = (usuario: string, rol: string, centro_id: string | null = null) => ({
    accion: 'crear',
    usuario,
    nombre: 'Persona Prueba Inventada',
    membresias: [{ rol, centro_id }],
  })
  const idDe = async (correo: string) => (await base.db.query<{ id: string }>('select id from auth.users where email = $1', [correo])).rows[0]?.id
  const vigentes = async (persona: string) =>
    (
      await base.db.query<{ clave: string }>(
        `select rol::text || '|' || coalesce(centro_id::text, '') as clave from public.membresias
          where persona_id = $1 and (hasta is null or hasta >= public.hoy_mx()) order by rol::text`,
        [persona],
      )
    ).rows.map((f) => f.clave)
  const activa = async (persona: string) =>
    (await base.db.query<{ activa: boolean }>('select activa from public.personas where id = $1', [persona])).rows[0]?.activa
  const clave = async (persona: string) =>
    (await base.db.query<{ clave: string }>('select encrypted_password as clave from auth.users where id = $1', [persona])).rows[0]?.clave

  /** Corre la prueba con Ernesto como Dirección de red, además de admin_app. */
  async function comoJefa(prueba: (jefa: ClienteDemo) => Promise<void>): Promise<void> {
    const { id } = (
      await base.db.query<{ id: string }>(`insert into public.membresias (persona_id, rol) values ($1, 'direccion') returning id`, [ernestoId])
    ).rows[0]!
    try {
      await prueba(ernesto)
    } finally {
      await base.db.query('delete from public.membresias where id = $1', [id])
    }
  }

  beforeAll(async () => {
    CDMX = (await base.db.query<{ id: string }>(`select id from public.centros where codigo = 'CDMX'`)).rows[0]!.id
    campoVer = { rol: 'campo', centro_id: VER }
    logisticaCdmx = { rol: 'logistica', centro_id: CDMX }
    ernesto = await entrarComo('ernesto.salinas')
    ernestoId = (await idDe('ernesto.salinas@ejemplo.test'))!
    lucia = (await idDe('lucia.ortega@ejemplo.test'))!
  })

  // Cada prueba empieza con una persona nueva de campo en VER.
  beforeEach(async () => {
    altas += 1
    const r = await invocar(ernesto, alta(`rosa${altas}.prueba@ejemplo.test`, 'campo', VER))
    expect(r.error).toBeNull()
    rosa = (r.data as { persona_id: string }).persona_id
  })

  it('cambiar un rol conserva los demás', async () => {
    const r = await invocar(ernesto, { accion: 'membresias', persona_id: rosa, mostradas: [campoVer], membresias: [campoVer, logisticaCdmx] })
    expect(r.error).toBeNull()
    expect(await vigentes(rosa)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
  })

  it('una versión anterior de la app, sin «mostradas», no cambia nada y pide actualizar', async () => {
    const r = await invocar(ernesto, { accion: 'membresias', persona_id: rosa, membresias: [logisticaCdmx] })
    expect(estado(r.error)).toBe(409)
    expect(await mensaje(r.error)).toBe('Actualiza la app para cambiar roles.')
    expect(await vigentes(rosa)).toEqual([`campo|${VER}`])
  })

  it('si los roles cambiaron desde que se abrió la pantalla, responde 409 y no cambia nada', async () => {
    const r = await invocar(ernesto, { accion: 'membresias', persona_id: rosa, mostradas: [logisticaCdmx], membresias: [logisticaCdmx] })
    expect(estado(r.error)).toBe(409)
    expect(await mensaje(r.error)).toMatch(/Los roles de esta persona cambiaron/)
    expect(await vigentes(rosa)).toEqual([`campo|${VER}`])
  })

  it('admin_app sin Dirección no cambia, desactiva ni restablece una cuenta reservada', async () => {
    const antes = await clave(lucia)
    for (const cuerpo of [
      { accion: 'membresias', mostradas: [direccionRed], membresias: [{ rol: 'mvz', centro_id: null }] },
      { accion: 'desactivar' },
      { accion: 'reactivar' },
      { accion: 'restablecer' },
    ]) {
      expect(estado((await invocar(ernesto, { ...cuerpo, persona_id: lucia })).error), cuerpo.accion).toBe(403)
    }
    expect(await activa(lucia)).toBe(true)
    expect(await vigentes(lucia)).toEqual(['direccion|'])
    expect(await clave(lucia)).toBe(antes)
  })

  it('todo o nada: si la base rechaza un rol, los anteriores siguen', async () => {
    const r = await invocar(ernesto, { accion: 'membresias', persona_id: rosa, mostradas: [campoVer], membresias: [{ rol: 'mvz', centro_id: null }, direccionRed] })
    expect(estado(r.error)).toBe(403)
    expect(await mensaje(r.error)).toBe('No puedes dar ni quitar uno de esos roles.')
    expect(await vigentes(rosa)).toEqual([`campo|${VER}`])
  })

  it('admin_app con centro se rechaza con un mensaje en español', async () => {
    await comoJefa(async (jefa) => {
      const r = await invocar(jefa, alta('uno.mas@ejemplo.test', 'admin_app', VER))
      expect(estado(r.error)).toBe(400)
      expect(await mensaje(r.error)).not.toMatch(/violates|relation/)
    })
    expect(await idDe('uno.mas@ejemplo.test')).toBeUndefined()
  })

  it('admin_app sin Dirección no crea otra cuenta admin_app', async () => {
    expect(estado((await invocar(ernesto, alta('otro.prueba@ejemplo.test', 'admin_app'))).error)).toBe(403)
    expect(await idDe('otro.prueba@ejemplo.test')).toBeUndefined()
  })

  it('si la base rechaza los roles del alta, la cuenta se deshace completa', async () => {
    const r = await invocar(ernesto, alta('sin.centro@ejemplo.test', 'campo', '00000000-0000-4000-8000-000000000000'))
    expect(estado(r.error)).toBe(400)
    expect(await mensaje(r.error)).toBe('Hay un rol o un centro que no es válido.')
    expect(await idDe('sin.centro@ejemplo.test')).toBeUndefined()
    expect((await base.db.query(`select 1 from public.personas where correo = 'sin.centro@ejemplo.test'`)).rows).toHaveLength(0)
  })

  it('desactivar a una persona que no existe no responde como si se hubiera hecho', async () => {
    const r = await invocar(ernesto, { accion: 'desactivar', persona_id: '00000000-0000-4000-8000-000000000000' })
    expect(estado(r.error)).toBe(403)
  })

  describe('la contraseña temporal se entrega solo si quien la pide todavía puede', () => {
    /** La primera contraseña que se genere será esta, para poder probarla después. */
    const conocida = () => generarContrasenaTemporal((b) => b.forEach((_, i) => (b[i] = [0, 23, 46][i % 3]! + i)))
    const fijarPrimera = () =>
      vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementationOnce((b) => {
        const bytes = b as Uint8Array
        bytes.forEach((_, i) => (bytes[i] = [0, 23, 46][i % 3]! + i))
        return b
      })

    /** Corre `sql` la primera vez que la base marca una contraseña como temporal y apunta cada marca. */
    async function alMarcar(sql: string, prueba: () => Promise<void>): Promise<void> {
      await base.db.exec(`
        create table public.prueba_marcas (n serial, huella text);
        create function public.prueba_al_marcar() returns trigger language plpgsql security definer as $f$
        begin
          insert into public.prueba_marcas (huella) values (new.huella);
          if (select count(*) from public.prueba_marcas) = 1 then ${sql}; end if;
          return new;
        end $f$;
        create trigger prueba_al_marcar after insert or update on public.contrasenas_temporales
          for each row execute function public.prueba_al_marcar();`)
      try {
        await prueba()
      } finally {
        await base.db.exec('drop trigger prueba_al_marcar on public.contrasenas_temporales; drop function public.prueba_al_marcar();')
      }
    }

    /** La primera marca fue la conocida; la cuenta ya tiene otra, marcada también, y con la conocida no abre. */
    async function comprobarQueNoAbre(correo: string): Promise<void> {
      const id = (await idDe(correo))!
      const marcas = await base.db.query<{ conocida: boolean }>(
        `select huella = md5(md5($1::text || ':' || $2::text)) as conocida from public.prueba_marcas order by n`,
        [id, conocida()],
      )
      await base.db.exec('drop table public.prueba_marcas')
      expect(marcas.rows).toEqual([{ conocida: true }, { conocida: false }])
      const r = await base.db.query<{ marcada: boolean }>(
        `select t.huella = md5(u.encrypted_password) as marcada
           from auth.users u join public.contrasenas_temporales t on t.persona_id = u.id where u.id = $1::uuid`,
        [id],
      )
      expect(r.rows).toEqual([{ marcada: true }])
      await expect(entrarComo(correo, conocida())).rejects.toThrow()
    }

    afterEach(() => vi.restoreAllMocks())

    it('restablecer con permiso entrega la contraseña y la cuenta abre con ella', async () => {
      fijarPrimera()
      const r = await invocar(ernesto, { accion: 'restablecer', persona_id: rosa })
      expect(r.error).toBeNull()
      expect((r.data as { contrasena_temporal: string }).contrasena_temporal).toBe(conocida())
      await expect(entrarComo(`rosa${altas}.prueba@ejemplo.test`, conocida())).resolves.toBeDefined()
    })

    it('si la cuenta ya no se puede administrar al restablecer, responde 403 sin contraseña', async () => {
      await alMarcar(`insert into public.membresias (persona_id, rol) values (new.persona_id, 'administracion')`, async () => {
        fijarPrimera()
        const r = await invocar(ernesto, { accion: 'restablecer', persona_id: rosa })
        expect(r.data).toBeNull()
        expect(estado(r.error)).toBe(403)
        expect(await (r.error as { context: Response }).context.text()).not.toContain(conocida())
      })
      await comprobarQueNoAbre(`rosa${altas}.prueba@ejemplo.test`)
    })

    /** La primera marca de contraseña temporal falla; las siguientes no. */
    async function conLaMarcaFallando(prueba: () => Promise<void>): Promise<void> {
      await base.db.exec(`
        create sequence public.prueba_fallos;
        create function public.prueba_falla_marca() returns trigger language plpgsql security definer as $f$
        begin
          if nextval('public.prueba_fallos') = 1 then raise exception 'falla de prueba'; end if;
          return new;
        end $f$;
        create trigger prueba_falla_marca before insert or update on public.contrasenas_temporales
          for each row execute function public.prueba_falla_marca();`)
      try {
        await prueba()
      } finally {
        await base.db.exec(
          'drop trigger prueba_falla_marca on public.contrasenas_temporales; drop function public.prueba_falla_marca(); drop sequence public.prueba_fallos;',
        )
      }
    }

    it.each([
      ['restablecer', 'La contraseña cambió, pero no se pudo marcar como temporal y no se entregó. Vuelve a tocar «Nueva contraseña temporal».'],
      ['crear', 'La cuenta se creó, pero no se pudo entregar su contraseña. Búscala en la lista y toca «Nueva contraseña temporal».'],
    ])('si falla la marca al %s, responde 500 y queda otra contraseña, marcada', async (accion, texto) => {
      const correo = accion === 'crear' ? 'sin.marca@ejemplo.test' : `rosa${altas}.prueba@ejemplo.test`
      await conLaMarcaFallando(async () => {
        fijarPrimera()
        const r = await invocar(ernesto, accion === 'crear' ? alta(correo, 'campo', VER) : { accion, persona_id: rosa })
        expect(r.data).toBeNull()
        expect(estado(r.error)).toBe(500)
        expect(await mensaje(r.error)).toBe(texto)
      })
      const r = await base.db.query<{ marcada: boolean; conocida: boolean }>(
        `select t.huella = md5(u.encrypted_password) as marcada, u.encrypted_password = md5(u.id::text || ':' || $2::text) as conocida
           from auth.users u join public.contrasenas_temporales t on t.persona_id = u.id where u.id = $1::uuid`,
        [await idDe(correo), conocida()],
      )
      expect(r.rows).toEqual([{ marcada: true, conocida: false }])
      await expect(entrarComo(correo, conocida())).rejects.toThrow()
    })

    it.each([
      ['restablecer', 'update', 'No supimos si la contraseña cambió. La anterior puede ya no servir: vuelve a tocar «Nueva contraseña temporal».'],
      ['crear', 'insert', 'Quizá la cuenta sí se creó: búscala en la lista antes de repetir.'],
    ])('si falla el cambio en las cuentas al %s, admite la duda y no entrega nada', async (accion, operacion, texto) => {
      await base.db.exec(`
        create function public.prueba_auth() returns trigger language plpgsql security definer as $f$
        begin raise exception 'falla de prueba'; end $f$;
        create trigger prueba_auth before ${operacion} on auth.users for each row execute function public.prueba_auth();`)
      try {
        const r = await invocar(ernesto, accion === 'crear' ? alta('sin.auth@ejemplo.test', 'campo', VER) : { accion, persona_id: rosa })
        expect(r.data).toBeNull()
        expect(estado(r.error)).toBe(500)
        expect(await mensaje(r.error)).toBe(texto)
      } finally {
        await base.db.exec('drop trigger prueba_auth on auth.users; drop function public.prueba_auth();')
      }
    })

    it('si se pierde el permiso durante el alta, responde 403 sin contraseña', async () => {
      const correo = 'tarde.prueba@ejemplo.test'
      try {
        await alMarcar(`update public.membresias set desde = public.hoy_mx() + 1 where persona_id = '${ernestoId}' and rol = 'admin_app'`, async () => {
          fijarPrimera()
          const r = await invocar(ernesto, alta(correo, 'campo', VER))
          expect(r.data).toBeNull()
          expect(estado(r.error)).toBe(403)
          expect(await (r.error as { context: Response }).context.text()).not.toContain(conocida())
        })
      } finally {
        await base.db.query(`update public.membresias set desde = public.hoy_mx() where persona_id = $1 and rol = 'admin_app'`, [ernestoId])
      }
      await comprobarQueNoAbre(correo)
    })

    it('Dirección con fecha de fin que crea una cuenta reservada recibe la contraseña, o no queda ninguna cuenta', async () => {
      const { id } = (
        await base.db.query<{ id: string }>(
          `insert into public.membresias (persona_id, rol, hasta) values ($1, 'direccion', public.hoy_mx() + 30) returning id`,
          [ernestoId],
        )
      ).rows[0]!
      try {
        const r = await invocar(ernesto, alta('jefa.temporal@ejemplo.test', 'administracion'))
        // Si la base admite ese alta, la contraseña abre; si no la admite, el alta se deshace completa.
        if (r.error) {
          expect(estado(r.error)).toBe(403)
          expect(await idDe('jefa.temporal@ejemplo.test')).toBeUndefined()
          expect((await base.db.query(`select 1 from public.personas where correo = 'jefa.temporal@ejemplo.test'`)).rows).toHaveLength(0)
        } else {
          const { contrasena_temporal } = r.data as { contrasena_temporal: string }
          await expect(entrarComo('jefa.temporal@ejemplo.test', contrasena_temporal)).resolves.toBeDefined()
        }
      } finally {
        await base.db.query('delete from public.membresias where id = $1', [id])
      }
    })
  })

  it('Dirección que administra sí puede', async () => {
    await comoJefa(async (jefa) => {
      expect((await invocar(jefa, { accion: 'desactivar', persona_id: lucia })).error).toBeNull()
      expect(await activa(lucia)).toBe(false)
      expect((await invocar(jefa, { accion: 'reactivar', persona_id: lucia })).error).toBeNull()
      expect(await activa(lucia)).toBe(true)
      expect((await invocar(jefa, { accion: 'restablecer', persona_id: lucia })).error).toBeNull()
      expect((await invocar(jefa, alta('otra.jefa@ejemplo.test', 'direccion'))).error).toBeNull()
    })
  })
})

describe('cuentas de clientes (RF-POR-02)', () => {
  let ernesto: ClienteDemo
  let org = ''
  const MURLOTA = '00000000-0000-4000-8000-000000000001'
  const crear = (cliente: ClienteDemo, organizacion_id: string, usuario = 'cliente.prueba@ejemplo.test') =>
    cliente.functions.invoke('admin-usuarios', {
      body: { accion: 'crear_cliente', usuario, nombre: 'Cliente Prueba Inventado', organizacion_id, rol: 'cliente_admin' },
    })
  const existe = async (correo = 'cliente.prueba@ejemplo.test') =>
    (await base.db.query('select 1 from auth.users where email = $1 union all select 1 from public.personas where correo = $1', [correo])).rows.length > 0

  beforeAll(async () => {
    ernesto = await entrarComo('ernesto.salinas')
    org = (await base.db.query<{ id: string }>(`insert into public.organizaciones (nombre, tipo) values ('Granja Inventada', 'productor') returning id`)).rows[0]!.id
  })

  it('sin aviso de privacidad publicado, responde 403 y no crea nada', async () => {
    // La demostración trae uno de ejemplo.
    await base.db.query('delete from public.avisos_privacidad where true')
    const r = await crear(ernesto, org)
    expect([estado(r.error), await mensaje(r.error)]).toEqual([403, SIN_ALTA_DE_CLIENTES])
    expect(await existe()).toBe(false)
  })

  describe('con el aviso publicado', () => {
    beforeAll(() => base.db.query('insert into public.avisos_privacidad (texto) values ($1)', ['Aviso inventado para pruebas. '.repeat(10)]))

    it('en Grupo Murlota, o si la pide quien no administra la app, responde 403', async () => {
      expect(estado((await crear(ernesto, MURLOTA)).error)).toBe(403)
      expect(estado((await crear(await entrarComo('lucia.ortega'), org)).error)).toBe(403)
      expect(await existe()).toBe(false)
    })

    it('si la base rechaza el rol después de crear la cuenta, el alta se deshace', async () => {
      await base.db.exec(`
        create function public.prueba_rol() returns trigger language plpgsql as $f$ begin raise exception 'falla de prueba'; end $f$;
        create trigger prueba_rol before insert on public.membresias for each row execute function public.prueba_rol();`)
      try {
        expect(estado((await crear(ernesto, org)).error)).toBe(500)
      } finally {
        await base.db.exec('drop trigger prueba_rol on public.membresias; drop function public.prueba_rol();')
      }
      expect(await existe()).toBe(false)
    })

    it('crea la cuenta sin centro y con contraseña temporal; repetirla responde 409', async () => {
      const r = await crear(ernesto, org)
      expect(r.error).toBeNull()
      const { persona_id, contrasena_temporal } = r.data as { persona_id: string; contrasena_temporal: string }
      const m = await base.db.query('select rol::text, centro_id, organizacion_id from public.membresias where persona_id = $1', [persona_id])
      expect(m.rows).toEqual([{ rol: 'cliente_admin', centro_id: null, organizacion_id: org }])
      const { data } = await (await entrarComo('cliente.prueba@ejemplo.test', contrasena_temporal)).auth.getSession()
      expect(data.session?.user.app_metadata?.must_change_password).toBe(true)
      expect(estado((await crear(ernesto, org)).error)).toBe(409)
    })
  })
})
