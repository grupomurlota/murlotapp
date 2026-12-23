// @vitest-environment node
/**
 * Cuentas y roles: quién administra a quién, guardado completo de roles y estado de acceso (0011).
 *
 * Una sola base para el archivo; cada prueba recibe personas recién creadas, así que ninguna
 * depende de los roles que cambió otra.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

interface Membresia {
  rol: string
  centro_id: string | null
}
interface EstadoDeAcceso {
  estado: string
  contrasena_vence_en: string | null
  contrasena_vencida: boolean
  segundo_paso: string
}

let base: BaseDePrueba
let VER = ''
let CDMX = ''
/** Dirección de red que además administra la app. */
let jefa = ''
let jefa2 = ''
/** Solo admin_app. */
let admin = ''
/** Solo Dirección. */
let dir = ''
/** Campo en VER y logística en CDMX. */
let ana = ''
let deAna: [Membresia, Membresia]
let ronda = 0

// --- Preparar -----------------------------------------------------------------

const crear = (nombre: string, rol: RolApp, centro: CodigoCentro | null) =>
  base.crearUsuarioDePrueba(`${nombre}.${ronda}@ejemplo.test`, rol, centro, { nombre })
const agregarMembresia: BaseDePrueba['agregarMembresia'] = (...datos) => base.agregarMembresia(...datos)
const terminaHoy = (persona: string, rol: RolApp) =>
  base.db.query('update public.membresias set hasta = public.hoy_mx() where persona_id = $1 and rol = $2::public.rol_app', [persona, rol])
const terminarTodas = (persona: string) =>
  base.db.query('update public.membresias set desde = public.hoy_mx() - 2, hasta = public.hoy_mx() - 1 where persona_id = $1', [persona])
const temporal = (persona: string) => base.db.query('select public.exigir_cambio_de_contrasena($1)', [persona])

// --- Hacer (con la sesión de alguien) -----------------------------------------

/** 'ok' o el código de error de PostgreSQL. */
const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(
    () => 'ok',
    (error: { code?: string }) => error.code ?? String(error),
  )
const llamarGuardar = (yo: string, persona: string, membresias: unknown, mostradas: unknown) =>
  base.comoUsuario(yo, (tx) =>
    tx.query('select public.guardar_membresias($1, $2::text::jsonb, $3::text::jsonb)', [
      persona,
      JSON.stringify(membresias),
      mostradas === null ? null : JSON.stringify(mostradas),
    ]),
  )
const guardar = (yo: string, persona: string, membresias: unknown, mostradas: unknown) =>
  codigo(llamarGuardar(yo, persona, membresias, mostradas))
const puedoAdministrar = (yo: string, persona: string) =>
  base.comoUsuario(yo, async (tx) => (await tx.query<{ puede: boolean }>('select public.puedo_administrar_cuenta($1) as puede', [persona])).rows[0]!.puede)
const estado = (yo: string) =>
  base.comoUsuario(yo, async (tx) => (await tx.query<{ e: EstadoDeAcceso }>('select public.mi_estado_de_acceso() as e')).rows[0]!.e)

// --- Verificar (sin RLS) ------------------------------------------------------

/** Membresías sin terminar, como `rol|centro`, en orden. */
const vigentes = async (persona: string) =>
  (
    await base.db.query<{ m: string }>(
      `select rol::text || '|' || coalesce(centro_id::text, '') as m from public.membresias
        where persona_id = $1 and (hasta is null or hasta >= public.hoy_mx()) order by 1`,
      [persona],
    )
  ).rows.map((f) => f.m)
/** Todas las membresías, también las terminadas. */
const totalDeFilas = async (persona: string) =>
  (await base.db.query('select 1 from public.membresias where persona_id = $1', [persona])).rows.length
/** Lo que mostraría la pantalla: roles internos sin terminar. */
const mostradasInternas = async (persona: string) =>
  (
    await base.db.query<Membresia>(
      `select rol::text as rol, centro_id from public.membresias
        where persona_id = $1 and organizacion_id is null and rol not in ('cliente_admin', 'cliente_usuario', 'agente')
          and (hasta is null or hasta >= public.hoy_mx())`,
      [persona],
    )
  ).rows

const red = (rol: string): Membresia => ({ rol, centro_id: null })

beforeAll(async () => {
  base = await crearBaseDePrueba()
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  deAna = [
    { rol: 'campo', centro_id: VER },
    { rol: 'logistica', centro_id: CDMX },
  ]
}, 120_000)

beforeEach(async () => {
  ronda += 1
  jefa = await crear('jefa', 'direccion', null)
  await agregarMembresia(jefa, 'admin_app', null)
  jefa2 = await crear('jefa2', 'direccion', null)
  await agregarMembresia(jefa2, 'admin_app', null)
  admin = await crear('admin', 'admin_app', null)
  dir = await crear('dir', 'direccion', null)
  ana = await crear('ana', 'campo', 'VER')
  await agregarMembresia(ana, 'logistica', 'CDMX')
})

afterAll(async () => {
  await base?.cerrar()
})

describe('guardar_membresias()', () => {
  it('sin los roles que mostró la pantalla, o si ya cambiaron, no cambia nada', async () => {
    expect(await guardar(admin, ana, [deAna[0]], null)).toBe('MU010')
    expect(await guardar(admin, ana, [deAna[0]], {})).toBe('MU010')
    expect(await guardar(admin, ana, [deAna[0]], [deAna[0]])).toBe('MU011')
    expect(await guardar(admin, ana, [deAna[0]], [...deAna, red('mvz')])).toBe('MU011')
    expect(await vigentes(ana)).toHaveLength(2)
  })

  it('todo o nada: si un rol no se puede dar, los anteriores siguen', async () => {
    for (const rol of ['direccion', 'administracion', 'admin_app']) {
      expect(await guardar(admin, ana, [red(rol)], deAna), rol).toBe('42501')
    }
    // «campo» necesita centro: lo rechaza la tabla.
    expect(await guardar(admin, ana, [deAna[0], red('mvz'), red('campo')], deAna)).toBe('23514')
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
    expect(await totalDeFilas(ana)).toBe(2)
  })

  it('agrega y quita en un solo paso, sin borrar el historial', async () => {
    expect(await guardar(admin, ana, [deAna[0], red('mvz')], deAna)).toBe('ok')
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, 'mvz|'])
    expect(await totalDeFilas(ana)).toBe(3)
  })

  it('guardar lo mismo que ya tiene no crea ni termina nada', async () => {
    expect(await guardar(admin, ana, deAna, deAna)).toBe('ok')
    expect(await vigentes(ana)).toHaveLength(2)
    expect(await totalDeFilas(ana)).toBe(2)
  })

  it('una cuenta reservada solo la cambia Dirección que administra; nadie cambia la suya', async () => {
    expect(await guardar(admin, dir, [red('direccion'), red('mvz')], [red('direccion')])).toBe('42501')
    expect(await guardar(jefa, jefa, [red('mvz')], [red('direccion'), red('admin_app')])).toBe('42501')
    expect(await guardar(jefa, dir, [red('mvz')], [red('direccion')])).toBe('ok')
    expect(await vigentes(dir)).toEqual(['mvz|'])
  })

  it('Dirección que administra puede dar un rol reservado', async () => {
    expect(await guardar(jefa, ana, [deAna[0], red('admin_app')], deAna)).toBe('ok')
    expect(await vigentes(ana)).toEqual(['admin_app|', `campo|${VER}`])
  })

  it('quien no administra la app no cambia roles', async () => {
    for (const yo of [dir, ana]) expect(await guardar(yo, admin, [red('mvz')], [red('admin_app')])).toBe('42501')
    expect(await guardar(dir, ana, [deAna[0]], deAna)).toBe('42501')
  })

  it('rechaza roles que no existen, que no son internos o repetidos', async () => {
    for (const mal of [[red('jefe')], [{ rol: 'agente', centro_id: VER }], [red('mvz'), red('mvz')], [{ centro_id: VER }], [], {}, null]) {
      expect(await guardar(admin, ana, mal, deAna), JSON.stringify(mal)).toBe('22023')
    }
    expect(await vigentes(ana)).toHaveLength(2)
  })

  it('deja una sola copia de un rol repetido y da rol a quien no tiene ninguno', async () => {
    await agregarMembresia(ana, 'campo', 'VER')
    expect(await guardar(admin, ana, deAna, [...deAna, deAna[0]])).toBe('ok')
    expect(await vigentes(ana)).toHaveLength(2)
    await terminarTodas(ana)
    expect(await guardar(admin, ana, [red('mvz')], [])).toBe('ok')
    expect(await vigentes(ana)).toEqual(['mvz|'])
  })

  it('un rol que empieza después cuenta como vigente y también se puede quitar', async () => {
    await base.db.query(`insert into public.membresias (persona_id, rol, desde) values ($1, 'mvz', public.hoy_mx() + 5)`, [ana])
    expect(await guardar(admin, ana, deAna, deAna)).toBe('MU011')
    expect(await guardar(admin, ana, deAna, [...deAna, red('mvz')])).toBe('ok')
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
  })

  it('no toca membresías de cliente ni de agente', async () => {
    const { rows } = await base.db.query<{ id: string }>(
      `insert into public.organizaciones (nombre, tipo) values ('Granja Inventada', 'productor') returning id`,
    )
    await agregarMembresia(ana, 'cliente_usuario', null, { organizacionId: rows[0]!.id })
    await agregarMembresia(ana, 'agente', 'VER')
    expect(await guardar(admin, ana, [deAna[0]], await mostradasInternas(ana))).toBe('ok')
    expect(await vigentes(ana)).toEqual([`agente|${VER}`, `campo|${VER}`, 'cliente_usuario|'])
  })

  it('explica en español qué pasó', async () => {
    await expect(llamarGuardar(admin, ana, [deAna[0]], null)).rejects.toThrow('Actualiza la app para cambiar roles.')
    await expect(llamarGuardar(admin, ana, [], deAna)).rejects.toThrow('Elige al menos un rol.')
    await expect(llamarGuardar(admin, ana, [red('jefe')], deAna)).rejects.toThrow('Hay un rol que no existe o está repetido.')
    await expect(llamarGuardar(admin, ana, [deAna[0]], [])).rejects.toThrow(
      'Los roles de esta persona cambiaron. Actualiza la lista y vuelve a intentarlo.',
    )
  })
})

describe('puedo_administrar_cuenta()', () => {
  it('admin_app administra cuentas sin rol reservado; Dirección que administra, todas menos la suya', async () => {
    expect(await puedoAdministrar(admin, ana)).toBe(true)
    for (const persona of [dir, jefa, admin]) expect(await puedoAdministrar(admin, persona)).toBe(false)
    for (const persona of [ana, dir, admin, jefa2]) expect(await puedoAdministrar(jefa, persona)).toBe(true)
    expect(await puedoAdministrar(jefa, jefa)).toBe(false)
    for (const yo of [dir, ana]) expect(await puedoAdministrar(yo, yo === ana ? dir : ana)).toBe(false)
  })

  it('quien administra con fecha de fin no administra cuentas reservadas', async () => {
    expect(await puedoAdministrar(jefa2, dir)).toBe(true)
    await terminaHoy(jefa2, 'direccion')
    expect(await puedoAdministrar(jefa2, dir)).toBe(false)
    expect(await puedoAdministrar(jefa2, ana)).toBe(true)
  })

  it('un rol reservado cuenta aunque todavía no empiece, y deja de contar cuando termina', async () => {
    await base.db.query(`insert into public.membresias (persona_id, rol, desde) values ($1, 'administracion', public.hoy_mx() + 5)`, [ana])
    expect(await puedoAdministrar(admin, ana)).toBe(false)
    await terminarTodas(ana)
    expect(await puedoAdministrar(admin, ana)).toBe(true)
  })
})

describe('mi_estado_de_acceso()', () => {
  it('dice activa, desactivada, contrasena_temporal y si ya venció', async () => {
    expect(await estado(ana)).toEqual({ estado: 'activa', contrasena_vence_en: null, contrasena_vencida: false, segundo_paso: 'no_requerido' })
    await temporal(ana)
    expect(await estado(ana)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vencida: false })
    expect(Date.parse((await estado(ana)).contrasena_vence_en!)).toBeGreaterThan(Date.now() + 6 * 86_400_000)
    await base.db.query(`update public.contrasenas_temporales set creado_en = now() - interval '8 days' where persona_id = $1`, [ana])
    expect(await estado(ana)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vencida: true })
    await base.db.query('update public.personas set activa = false where id = $1', [ana])
    expect((await estado(ana)).estado).toBe('desactivada')
  })

  it('una marca puesta a mano también es contraseña temporal, sin fecha de vencimiento', async () => {
    await base.db.query(`update auth.users set raw_app_meta_data = '{"must_change_password": true}' where id = $1`, [ana])
    expect(await estado(ana)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vence_en: null, contrasena_vencida: false })
  })

  it('una cuenta sin perfil es sin_persona', async () => {
    const { rows } = await base.db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [`sin.perfil.${ronda}@ejemplo.test`])
    expect((await estado(rows[0]!.id)).estado).toBe('sin_persona')
  })
})

describe('permisos de las funciones', () => {
  it('las internas no se llaman desde la app y ninguna está abierta a visitantes', async () => {
    const { rows } = await base.db.query<{ funcion: string; sesion: boolean; visitante: boolean }>(
      `select p.proname as funcion, has_function_privilege('authenticated', p.oid, 'execute') as sesion,
              has_function_privilege('anon', p.oid, 'execute') as visitante
         from pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and p.proname in ('cuenta_reservada', 'estado_de_cuenta', 'puedo_administrar_cuenta', 'mi_estado_de_acceso', 'guardar_membresias')
        order by 1`,
    )
    expect(rows).toEqual([
      { funcion: 'cuenta_reservada', sesion: false, visitante: false },
      { funcion: 'estado_de_cuenta', sesion: false, visitante: false },
      { funcion: 'guardar_membresias', sesion: true, visitante: false },
      { funcion: 'mi_estado_de_acceso', sesion: true, visitante: false },
      { funcion: 'puedo_administrar_cuenta', sesion: true, visitante: false },
    ])
  })
})
