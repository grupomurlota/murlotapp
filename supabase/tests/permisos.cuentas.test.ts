// @vitest-environment node
/**
 * Cuentas y roles: quién administra a quién (0011 y 0012), guardado completo de roles y estado de acceso.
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
/** Membresía con periodo en días desde hoy (hasta nulo = sin fin) y creada hace `antiguedad` días. Regresa el id. */
const conPeriodo = async (persona: string, rol: RolApp, desde: number, hasta: number | null, antiguedad = 0) => {
  const { rows } = await base.db.query<{ id: string }>(
    `insert into public.membresias (persona_id, rol, desde, hasta)
     values ($1, $2::public.rol_app, public.hoy_mx() + $3::int, public.hoy_mx() + $4::int) returning id`,
    [persona, rol, desde, hasta],
  )
  // Un disparador fija creado_en en cada alta y edición: se apaga solo para esta fecha.
  await base.db.exec(`alter table public.membresias disable trigger membresias_columnas_comunes`)
  await base.db.query('update public.membresias set creado_en = now() - make_interval(days => $2::int) where id = $1', [rows[0]!.id, antiguedad])
  await base.db.exec(`alter table public.membresias enable trigger membresias_columnas_comunes`)
  return rows[0]!.id
}
const temporal = (persona: string) => base.db.query('select public.exigir_cambio_de_contrasena($1)', [persona])
/** La persona guarda una contraseña nueva y la app quita la marca, con su sesión. */
const cambiarContrasena = async (persona: string) => {
  await base.db.query(`update auth.users set encrypted_password = 'huella-nueva' where id = $1`, [persona])
  await base.comoUsuario(persona, (tx) => tx.query('select public.marcar_contrasena_cambiada()'))
}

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

// Directo en las tablas, sin funciones.
const insertar = (yo: string, persona: string, rol: RolApp) =>
  base.comoUsuario(yo, (tx) => tx.query('insert into public.membresias (persona_id, rol) values ($1, $2::public.rol_app)', [persona, rol]))
const cerrarRoles = (yo: string, persona: string) =>
  base.comoUsuario(yo, (tx) =>
    tx.query('update public.membresias set desde = public.hoy_mx() - 2, hasta = public.hoy_mx() - 1 where persona_id = $1 returning id', [persona]),
  )
const borrarRoles = (yo: string, persona: string) =>
  base.comoUsuario(yo, (tx) => tx.query('delete from public.membresias where persona_id = $1 returning id', [persona]))
const desactivar = (yo: string, persona: string) =>
  base.comoUsuario(yo, (tx) => tx.query('update public.personas set activa = false where id = $1 returning id', [persona]))
const cambiarCorreo = (yo: string, persona: string, correo: string) =>
  base.comoUsuario(yo, (tx) => tx.query('update public.personas set correo = $2 where id = $1', [persona, correo]))
/** Turnos (candados de aviso) que ocupa una acción hasta que termina su transacción. */
const turnos = (yo: string, accion: (tx: Parameters<Parameters<BaseDePrueba['comoUsuario']>[1]>[0]) => Promise<unknown>) =>
  base.comoUsuario(yo, async (tx) => {
    await accion(tx)
    return (await tx.query(`select classid::text, objid::text, mode from pg_locks where locktype = 'advisory' order by 1, 2`)).rows
  })
/** Cuántas filas cambió. */
const filas = async (accion: Promise<{ rows: unknown[] }>) => (await accion).rows.length
/**
 * `yo` pierde el acceso y su cambio llega después, en una sola conexión: todo va como superusuario, que
 * se salta RLS, y solo cuenta el error del cambio. La sesión de `yo` se pone después de desactivarlo.
 */
const cambiarTrasPerderAcceso = async (
  yo: string,
  persona: string,
  cambio = 'update public.personas set activa = false where id = $1',
) => {
  let resultado = ''
  await base.db.transaction(async (tx) => {
    await tx.query('update public.personas set activa = false where id = $1', [yo])
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' })])
    resultado = await codigo(tx.query(cambio, [persona]))
    if (resultado !== 'ok') await tx.rollback()
  })
  return resultado
}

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
/** Ids de las membresías sin terminar de un rol, en orden. */
const idsVigentes = async (persona: string, rol: RolApp) =>
  (
    await base.db.query<{ id: string }>(
      `select id from public.membresias
        where persona_id = $1 and rol = $2::public.rol_app and (hasta is null or hasta >= public.hoy_mx()) order by id`,
      [persona, rol],
    )
  ).rows.map((f) => f.id)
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

const activa = async (persona: string) =>
  (await base.db.query<{ activa: boolean }>('select activa from public.personas where id = $1', [persona])).rows[0]!.activa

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

  it('de un rol repetido queda la copia que cubre a las demás, aunque sea más nueva', async () => {
    await conPeriodo(ana, 'compras', -10, 3, 10)
    const sinFin = await conPeriodo(ana, 'compras', 0, null, 1)
    const actuales = [...deAna, red('compras')]
    expect(await guardar(admin, ana, [...actuales, red('mvz')], actuales)).toBe('ok')
    expect(await idsVigentes(ana, 'compras')).toEqual([sinFin])
    expect(await idsVigentes(ana, 'mvz')).toHaveLength(1)
  })

  it('dos periodos seguidos del mismo rol se quedan los dos', async () => {
    const seguidos = [await conPeriodo(ana, 'compras', -10, 3, 10), await conPeriodo(ana, 'compras', 4, null, 1)].sort()
    const actuales = [...deAna, red('compras')]
    expect(await guardar(admin, ana, [...actuales, red('mvz')], actuales)).toBe('ok')
    expect(await idsVigentes(ana, 'compras')).toEqual(seguidos)
  })

  it('de tres copias iguales queda solo la que se creó primero', async () => {
    await conPeriodo(ana, 'compras', -2, null, 1)
    const primera = await conPeriodo(ana, 'compras', 0, null, 9)
    await conPeriodo(ana, 'compras', -5, null, 4)
    const actuales = [...deAna, red('compras')]
    expect(await guardar(admin, ana, actuales, actuales)).toBe('ok')
    expect(await idsVigentes(ana, 'compras')).toEqual([primera])
  })

  it('quita un rol que ya tenía fecha de fin, con todos sus periodos', async () => {
    await conPeriodo(ana, 'compras', -10, 3)
    await conPeriodo(ana, 'compras', 4, 20)
    expect(await guardar(admin, ana, deAna, [...deAna, red('compras')])).toBe('ok')
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
    expect(await totalDeFilas(ana)).toBe(4)
  })

  it('un rol en un centro inactivo sigue igual al cambiar otro', async () => {
    const TET = await base.idCentro('TET')
    await agregarMembresia(ana, 'campo', 'TET')
    await base.db.query('update public.centros set activo = false where id = $1', [TET])
    const enTet = { rol: 'campo', centro_id: TET }
    expect(await guardar(admin, ana, [deAna[0], enTet, red('mvz')], [...deAna, enTet])).toBe('ok')
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `campo|${TET}`, 'mvz|'].sort())
  })

  it('cada elemento de las listas trae rol y centro', async () => {
    const incompletos = [null, 'x', 5, [], {}, { rol: 'mvz' }]
    for (const mal of [...incompletos, { rol: null, centro_id: null }]) {
      const error = llamarGuardar(admin, ana, [deAna[0], mal], deAna)
      await expect(error, JSON.stringify(mal)).rejects.toMatchObject({ code: '22023', message: 'Hay un rol que no existe o está repetido.' })
    }
    for (const mal of [...incompletos, { centro_id: null }]) {
      const error = llamarGuardar(admin, ana, [deAna[0]], [...deAna, mal])
      await expect(error, JSON.stringify(mal)).rejects.toMatchObject({ code: 'MU010', message: 'Actualiza la app para cambiar roles.' })
    }
    expect(await vigentes(ana)).toHaveLength(2)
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

  it('sin persona responde que no', async () => {
    const { rows } = await base.comoUsuario(jefa, (tx) => tx.query('select public.puedo_administrar_cuenta(null) as puede'))
    expect(rows).toEqual([{ puede: false }])
    expect(await codigo(base.comoUsuario(admin, (tx) => tx.query(`select public.guardar_membresias(null, '[{"rol": "mvz", "centro_id": null}]', '[]')`)))).toBe('42501')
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

describe('cuentas protegidas: cambios directos en las tablas', () => {
  it('admin_app siempre es de toda la red', async () => {
    expect(await codigo(base.db.query(`insert into public.membresias (persona_id, rol, centro_id) values ($1, 'admin_app', $2)`, [ana, VER]))).toBe('23514')
  })

  it('es_admin_app() no cuenta un admin_app de un solo centro', async () => {
    await base.db.transaction(async (tx) => {
      await tx.exec('alter table public.membresias drop constraint if exists membresias_admin_app_red')
      await tx.query(`insert into public.membresias (persona_id, rol, centro_id) values ($1, 'admin_app', $2)`, [ana, VER])
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ana, role: 'authenticated' })])
      expect((await tx.query('select public.es_admin_app() as es')).rows).toEqual([{ es: false }])
      await tx.rollback()
    })
  })

  it('sin Dirección no se da, quita ni cambia un rol reservado, ni otro rol de una cuenta reservada', async () => {
    expect(await codigo(insertar(admin, ana, 'admin_app'))).toBe('42501')
    expect(await codigo(insertar(admin, dir, 'mvz'))).toBe('42501')
    expect(await filas(cerrarRoles(admin, dir))).toBe(0)
    expect(await filas(borrarRoles(admin, dir))).toBe(0)
    await agregarMembresia(dir, 'campo', 'VER')
    expect(await filas(cerrarRoles(admin, dir))).toBe(0)
    expect(await filas(borrarRoles(admin, dir))).toBe(0)
    // Tampoco pasando a otra persona o a otro rol una membresía que sí administra.
    for (const cambio of [`persona_id = '${dir}'`, `rol = 'direccion', centro_id = null`]) {
      const mover = base.comoUsuario(admin, (tx) => tx.query(`update public.membresias set ${cambio} where persona_id = $1 and rol = 'campo'`, [ana]))
      expect(await codigo(mover), cambio).toBe('42501')
    }
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
    expect(await vigentes(dir)).toEqual([`campo|${VER}`, 'direccion|'])
  })

  it('puedo_administrar_membresia(): la cuenta y, si el rol es reservado, además Dirección', async () => {
    const puede = (yo: string, persona: string, rol: RolApp) =>
      base.comoUsuario(yo, async (tx) =>
        (await tx.query<{ p: boolean }>('select public.puedo_administrar_membresia($1, $2::public.rol_app) as p', [persona, rol])).rows[0]!.p,
      )
    for (const rol of ['direccion', 'administracion', 'admin_app'] as const) {
      expect(await puede(admin, ana, rol), rol).toBe(false)
      expect(await puede(jefa, ana, rol), rol).toBe(true)
      expect(await puede(jefa, jefa, rol), rol).toBe(false)
    }
    expect(await puede(admin, ana, 'mvz')).toBe(true)
    expect(await puede(admin, dir, 'mvz')).toBe(false)
    expect(await puede(dir, ana, 'mvz')).toBe(false)
  })

  it('sin Dirección no se reabre un rol reservado que ya terminó', async () => {
    await base.db.query(
      `insert into public.membresias (persona_id, rol, desde, hasta) values ($1, 'direccion', public.hoy_mx() - 9, public.hoy_mx() - 1)`,
      [ana],
    )
    const reabrir = (yo: string) =>
      base.comoUsuario(yo, (tx) => tx.query(`update public.membresias set hasta = null where persona_id = $1 and rol = 'direccion' returning id`, [ana]))
    expect(await filas(reabrir(admin))).toBe(0)
    expect(await filas(reabrir(jefa))).toBe(1)
  })

  it('Dirección que administra sí da, cierra y borra roles reservados de otra persona', async () => {
    expect(await codigo(insertar(jefa, ana, 'administracion'))).toBe('ok')
    expect(await filas(cerrarRoles(jefa, dir))).toBe(1)
    expect(await filas(borrarRoles(jefa, admin))).toBe(1)
  })

  it('sin Dirección no se desactiva una cuenta reservada; nadie se desactiva a sí mismo', async () => {
    const nadie: [string, string][] = [[admin, dir], [admin, jefa], [jefa, jefa], [admin, admin]]
    for (const [yo, quien] of nadie) expect(await filas(desactivar(yo, quien))).toBe(0)
    expect(await filas(desactivar(jefa, dir))).toBe(1)
    expect(await filas(desactivar(admin, ana))).toBe(1)
  })

  it('Dirección sin admin_app, o quien administraba y está en baja, no cambia cuentas', async () => {
    await base.db.query('update public.personas set activa = false where id = $1', [jefa2])
    for (const yo of [dir, jefa2]) {
      expect(await filas(desactivar(yo, ana))).toBe(0)
      expect(await filas(borrarRoles(yo, ana))).toBe(0)
      expect(await codigo(insertar(yo, ana, 'mvz'))).toBe('42501')
    }
  })

  it('si quien hizo el cambio deja de administrar, el cambio no se aplica', async () => {
    // Imita a dos personas que se quitan el acceso a la vez: jefa2 pierde el suyo y su cambio llega después.
    expect(await cambiarTrasPerderAcceso(jefa2, jefa)).toBe('42501')
    expect(await activa(jefa)).toBe(true)
    // Lo mismo al cambiar, quitar o dar roles.
    for (const cambio of [
      'update public.membresias set desde = public.hoy_mx() - 2, hasta = public.hoy_mx() - 1 where persona_id = $1',
      'delete from public.membresias where persona_id = $1',
      `insert into public.membresias (persona_id, rol) values ($1, 'mvz')`,
    ]) {
      expect(await cambiarTrasPerderAcceso(jefa2, jefa, cambio), cambio).toBe('42501')
    }
    await agregarMembresia(jefa, 'campo', 'VER')
    expect(await cambiarTrasPerderAcceso(jefa2, jefa, `delete from public.membresias where persona_id = $1 and rol = 'campo'`)).toBe('42501')
    expect(await vigentes(jefa)).toEqual(['admin_app|', `campo|${VER}`, 'direccion|'])
    expect(await activa(jefa2)).toBe(true)
  })

  it('los cambios de roles y de cuentas reservadas toman el mismo turno que guardar_membresias()', async () => {
    const deLaApp = await turnos(admin, (tx) =>
      tx.query('select public.guardar_membresias($1, $2::text::jsonb, $2::text::jsonb)', [ana, JSON.stringify(deAna)]),
    )
    expect(deLaApp).toEqual([expect.objectContaining({ mode: 'ExclusiveLock' })])
    const directos: [string, string, string, string][] = [
      ['alta de rol', admin, `insert into public.membresias (persona_id, rol) values ($1, 'mvz')`, ana],
      ['cambio de rol', admin, `update public.membresias set hasta = public.hoy_mx() where persona_id = $1 and rol = 'campo'`, ana],
      ['baja de rol', admin, `delete from public.membresias where persona_id = $1 and rol = 'campo'`, ana],
      ['cuenta reservada', jefa, `update public.personas set nombre = 'Dirección Inventada' where id = $1`, dir],
    ]
    for (const [caso, yo, cambio, persona] of directos) {
      expect(await turnos(yo, (tx) => tx.query(cambio, [persona])), caso).toEqual(deLaApp)
    }
  })

  it('una cuenta sin rol reservado, o quien no administra, no ocupa el turno', async () => {
    expect(await turnos(admin, (tx) => tx.query(`update public.personas set nombre = 'Ana Inventada' where id = $1`, [ana]))).toEqual([])
    expect(await turnos(ana, (tx) => tx.query('delete from public.membresias where persona_id = $1', [ana]))).toEqual([])
  })

  it('la revisión final lee lo último guardado: su función es volatile', async () => {
    const { rows } = await base.db.query(`select provolatile::text as v from pg_proc where oid = 'public.revisar_cuenta_reservada()'::regprocedure`)
    expect(rows).toEqual([{ v: 'v' }])
  })

  it('quien administra con fecha de fin no quita a quien administra sin ella', async () => {
    await terminaHoy(jefa2, 'direccion')
    expect(await filas(desactivar(jefa2, jefa))).toBe(0)
    expect(await codigo(insertar(jefa2, ana, 'direccion'))).toBe('42501')
    expect(await guardar(jefa2, ana, [...deAna, red('direccion')], deAna)).toBe('42501')
    // Las cuentas sin rol reservado sí.
    expect(await guardar(jefa2, ana, [...deAna, red('mvz')], deAna)).toBe('ok')
  })

  it('Dirección sin fin, pero de un centro o que empieza después, no cuenta como Dirección de red sin fin', async () => {
    const deUnCentro = await crear('jefa.centro', 'admin_app', null)
    await agregarMembresia(deUnCentro, 'direccion', 'VER')
    const empiezaDespues = await crear('jefa.despues', 'admin_app', null)
    await conPeriodo(empiezaDespues, 'direccion', 31, null)
    for (const yo of [deUnCentro, empiezaDespues]) {
      await conPeriodo(yo, 'direccion', 0, 30)
      expect(await codigo(insertar(yo, ana, 'direccion'))).toBe('42501')
    }
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
  })

  it('no se da un rol reservado a una cuenta con contraseña temporal pendiente', async () => {
    await temporal(ana)
    expect(await codigo(insertar(jefa, ana, 'direccion'))).toBe('MU012')
    await expect(insertar(jefa, ana, 'direccion')).rejects.toThrow('Primero debe cambiar su contraseña temporal.')
    expect(await guardar(jefa, ana, [...deAna, red('admin_app')], deAna)).toBe('MU012')
    // Un rol que no es reservado sí.
    expect(await codigo(insertar(jefa, ana, 'mvz'))).toBe('ok')
    await cambiarContrasena(ana)
    expect(await codigo(insertar(jefa, ana, 'direccion'))).toBe('ok')
  })

  it('con contraseña temporal pendiente tampoco se reabre un rol reservado ni se da por un tiempo', async () => {
    const terminada = await conPeriodo(ana, 'direccion', -9, -1)
    await temporal(ana)
    const conJefa = (sql: string, datos: unknown[]) => codigo(base.comoUsuario(jefa, (tx) => tx.query(sql, datos)))
    const reabrir = 'update public.membresias set hasta = public.hoy_mx() + $2::int where id = $1'
    for (const dias of [null, 0, 30]) expect(await conJefa(reabrir, [terminada, dias]), `hasta ${dias}`).toBe('MU012')
    const porUnTiempo = `insert into public.membresias (persona_id, rol, hasta) values ($1, 'direccion', public.hoy_mx() + 30)`
    expect(await conJefa(porUnTiempo, [ana])).toBe('MU012')
    expect(await codigo(insertar(jefa, ana, 'administracion'))).toBe('MU012')
    expect(await vigentes(ana)).toEqual([`campo|${VER}`, `logistica|${CDMX}`])
  })

  it('a una cuenta reservada con contraseña temporal sí se le quita el rol', async () => {
    await temporal(dir)
    expect(await guardar(jefa, dir, [red('mvz')], [red('direccion')])).toBe('ok')
    expect(await vigentes(dir)).toEqual(['mvz|'])
  })

  it('el correo de una persona no se cambia directo', async () => {
    expect(await codigo(cambiarCorreo(jefa, ana, 'otro@ejemplo.test'))).toBe('42501')
    // Los demás datos sí.
    expect(await codigo(base.comoUsuario(admin, (tx) => tx.query(`update public.personas set nombre = 'Ana Inventada' where id = $1`, [ana])))).toBe('ok')
  })

  it('el id de una persona no se cambia con sesión', async () => {
    // Sin roles, para que solo lo detenga esta regla y no las llaves foráneas.
    const { rows } = await base.db.query<{ id: string }>('insert into auth.users (email) values ($1), ($2) returning id', [
      `sin.roles.${ronda}@ejemplo.test`,
      `otra.cuenta.${ronda}@ejemplo.test`,
    ])
    const [persona, otra] = [rows[0]!.id, rows[1]!.id]
    await base.db.query(`insert into public.personas (id, nombre) values ($1, 'Sin Roles')`, [persona])
    expect(await codigo(base.comoUsuario(jefa, (tx) => tx.query('update public.personas set id = $2 where id = $1', [persona, otra])))).toBe('42501')
  })

  it('el SQL Editor conserva el plan de emergencia', async () => {
    expect(
      await codigo(base.db.query('update public.personas set correo = $2, activa = true where id = $1', [jefa, `jefa.nueva.${ronda}@ejemplo.test`])),
    ).toBe('ok')
    await temporal(ana)
    expect(await codigo(base.db.query(`insert into public.membresias (persona_id, rol) values ($1, 'direccion'), ($1, 'admin_app')`, [ana]))).toBe('ok')
    expect(await codigo(base.db.query('delete from public.membresias where persona_id = $1', [jefa]))).toBe('ok')
  })

  it('un alta que falla a la mitad se puede deshacer con la llave de servicio', async () => {
    const correo = `a.medias.${ronda}@ejemplo.test`
    const id = (await base.db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [correo])).rows[0]!.id
    await base.comoUsuario(admin, (tx) => tx.query(`insert into public.personas (id, nombre, correo) values ($1, 'A Medias', $2)`, [id, correo]))
    await temporal(id)
    const deshecha = await base.comoServicio(async (tx) => {
      const { rows } = await tx.query('select public.deshacer_alta($1) as ok', [id])
      await tx.query('delete from auth.users where id = $1', [id])
      return rows
    })
    expect(deshecha).toEqual([{ ok: true }])
    expect((await base.db.query('select 1 from public.contrasenas_temporales where persona_id = $1', [id])).rows).toEqual([])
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
          and p.proname in ('cuenta_reservada', 'estado_de_cuenta', 'puedo_administrar_cuenta', 'mi_estado_de_acceso', 'guardar_membresias',
                            'proteger_persona', 'tomar_turno_de_cuentas', 'revisar_cuenta_reservada', 'sesion_con_codigo', 'apartar_correo')
        order by 1`,
    )
    expect(rows).toEqual([
      { funcion: 'apartar_correo', sesion: false, visitante: false },
      { funcion: 'cuenta_reservada', sesion: false, visitante: false },
      { funcion: 'estado_de_cuenta', sesion: false, visitante: false },
      { funcion: 'guardar_membresias', sesion: true, visitante: false },
      { funcion: 'mi_estado_de_acceso', sesion: true, visitante: false },
      { funcion: 'proteger_persona', sesion: false, visitante: false },
      { funcion: 'puedo_administrar_cuenta', sesion: true, visitante: false },
      { funcion: 'revisar_cuenta_reservada', sesion: false, visitante: false },
      { funcion: 'sesion_con_codigo', sesion: false, visitante: false },
      { funcion: 'tomar_turno_de_cuentas', sesion: false, visitante: false },
    ])
  })

  it('guardar_membresias corre con los permisos de quien llama', async () => {
    const { rows } = await base.db.query(`select prosecdef from pg_proc where oid = 'public.guardar_membresias(uuid, jsonb, jsonb)'::regprocedure`)
    expect(rows).toEqual([{ prosecdef: false }])
  })
})
