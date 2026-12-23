// @vitest-environment node
/**
 * Pruebas de permisos por fila del bloque 0 (RF-ACC-02, RF-ACC-03, RF-ACC-05,
 * RF-ACC-07, RF-CEN-14). Demuestran, rol por rol, que nadie ve ni edita lo que
 * no le toca. Todas las personas y montos son inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Transaction } from '@electric-sql/pglite'
import { crearBaseDePrueba, type BaseDePrueba } from './harness'

let base: BaseDePrueba

const u = {
  admin: '',
  direccion: '',
  administracion: '',
  mvz: '',
  comercial: '',
  respVer: '',
  campoVer: '',
  respCdmx: '',
  campoCdmx: '',
  campoCdmx2: '',
}
let VER = ''
let CDMX = ''

async function filas<T>(tx: Transaction, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows
}

async function codigosCentrosVisibles(uid: string): Promise<string[]> {
  return base.comoUsuario(uid, async (tx) =>
    (await filas<{ codigo: string }>(tx, 'select codigo from public.centros order by codigo')).map((f) => f.codigo),
  )
}

async function personasVisibles(uid: string): Promise<string[]> {
  return base.comoUsuario(uid, async (tx) =>
    (await filas<{ id: string }>(tx, 'select id from public.personas')).map((f) => f.id),
  )
}

async function rolesDe(personaId: string): Promise<string[]> {
  const res = await base.db.query<{ rol: string }>(
    'select rol::text as rol from public.membresias where persona_id = $1 order by rol',
    [personaId],
  )
  return res.rows.map((f) => f.rol)
}

async function capturarCaja(uid: string, centroId: string, concepto: string, monto = '150.00'): Promise<string> {
  return base.comoUsuario(uid, async (tx) => {
    const res = await filas<{ id: string }>(
      tx,
      `insert into finanzas.movimientos_caja (centro_id, concepto, categoria, tipo, monto)
       values ($1, $2, 'insumos', 'gasto', $3) returning id`,
      [centroId, concepto, monto],
    )
    const id = res[0]?.id
    if (!id) throw new Error('No se capturó el movimiento')
    return id
  })
}

async function conceptosCajaVisibles(uid: string): Promise<string[]> {
  return base.comoUsuario(uid, async (tx) =>
    (await filas<{ concepto: string }>(tx, 'select concepto from finanzas.movimientos_caja order by concepto')).map(
      (f) => f.concepto,
    ),
  )
}

beforeAll(async () => {
  base = await crearBaseDePrueba()
  VER = await base.idCentro('VER')
  CDMX = await base.idCentro('CDMX')
  u.admin = await base.crearUsuarioDePrueba('admin@ejemplo.test', 'admin_app', null)
  u.direccion = await base.crearUsuarioDePrueba('direccion@ejemplo.test', 'direccion', null)
  u.administracion = await base.crearUsuarioDePrueba('administracion@ejemplo.test', 'administracion', null)
  u.mvz = await base.crearUsuarioDePrueba('mvz@ejemplo.test', 'mvz', null)
  u.comercial = await base.crearUsuarioDePrueba('comercial@ejemplo.test', 'comercial', null)
  u.respVer = await base.crearUsuarioDePrueba('resp.veranda@ejemplo.test', 'responsable_centro', 'VER')
  u.campoVer = await base.crearUsuarioDePrueba('campo.veranda@ejemplo.test', 'campo', 'VER')
  u.respCdmx = await base.crearUsuarioDePrueba('resp.cdmx@ejemplo.test', 'responsable_centro', 'CDMX')
  u.campoCdmx = await base.crearUsuarioDePrueba('campo.cdmx@ejemplo.test', 'campo', 'CDMX')
  u.campoCdmx2 = await base.crearUsuarioDePrueba('campo2.cdmx@ejemplo.test', 'campo', 'CDMX')
})

afterAll(async () => {
  await base?.cerrar()
})

describe('estructura de seguridad', () => {
  it('todas las tablas de public y finanzas tienen RLS activado', async () => {
    const res = await base.db.query<{ tabla: string }>(`
      select n.nspname || '.' || c.relname as tabla
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname in ('public', 'finanzas') and not c.relrowsecurity`)
    expect(res.rows).toEqual([])
  })

  it('ninguna política aplica a anon ni a public', async () => {
    const res = await base.db.query<{ policyname: string }>(`
      select policyname from pg_policies
      where schemaname in ('public', 'finanzas')
        and (roles && array['public', 'anon']::name[])`)
    expect(res.rows).toEqual([])
  })

  it('anon no tiene ningún permiso sobre tablas ni funciones propias', async () => {
    const tablas = await base.db.query<{ tabla: string }>(`
      select n.nspname || '.' || c.relname as tabla
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v') and n.nspname in ('public', 'finanzas')
        and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
          or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))`)
    expect(tablas.rows).toEqual([])

    const funciones = await base.db.query<{ funcion: string }>(`
      select p.oid::regprocedure::text as funcion
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'finanzas') and has_function_privilege('anon', p.oid, 'execute')`)
    expect(funciones.rows).toEqual([])

    const esquema = await base.db.query<{ anon: boolean; authenticated: boolean }>(`
      select has_schema_privilege('anon', 'finanzas', 'usage') as anon,
             has_schema_privilege('authenticated', 'finanzas', 'usage') as authenticated`)
    expect(esquema.rows[0]).toEqual({ anon: false, authenticated: true })
  })

  it('las tablas nuevas de public no nacen con permisos para anon', async () => {
    await base.db.exec('create table public.tabla_temporal_prueba (id int)')
    const res = await base.db.query<{ anon: boolean }>(
      `select has_table_privilege('anon', 'public.tabla_temporal_prueba', 'select') as anon`,
    )
    await base.db.exec('drop table public.tabla_temporal_prueba')
    expect(res.rows[0]?.anon).toBe(false)
  })

  it('authenticated sí puede usar las funciones auxiliares', async () => {
    const res = await base.db.query<{ ok: boolean }>(`
      select bool_and(has_function_privilege('authenticated', f, 'execute')) as ok
      from unnest(array[
        'public.mi_persona_id()', 'public.tengo_rol(public.rol_app[])', 'public.es_admin_app()',
        'public.puedo_ver_centro(uuid)', 'public.tengo_rol_en_centro(uuid, public.rol_app[])',
        'public.marcar_contrasena_cambiada()'
      ]::regprocedure[]) as f`)
    expect(res.rows[0]?.ok).toBe(true)
  })

  it('el seed trae a Grupo Murlota y los cinco centros, con Veranda y CDMX activos', async () => {
    const centros = await base.db.query<{ codigo: string; activo: boolean }>(
      'select codigo, activo from public.centros order by codigo',
    )
    expect(centros.rows).toEqual([
      { codigo: 'CDMX', activo: true },
      { codigo: 'COL', activo: false },
      { codigo: 'TET', activo: false },
      { codigo: 'VCZ', activo: false },
      { codigo: 'VER', activo: true },
    ])
    const orgs = await base.db.query<{ nombre: string }>(`select nombre from public.organizaciones where tipo = 'murlota'`)
    expect(orgs.rows).toEqual([{ nombre: 'Grupo Murlota' }])
    const personas = await base.db.query<{ n: number }>(
      `select count(*)::int as n from public.personas where correo not like '%@ejemplo.test'`,
    )
    expect(personas.rows[0]?.n).toBe(0)
  })
})

describe('centros: cada quien ve solo los suyos', () => {
  it('el responsable de Veranda solo ve Veranda', async () => {
    expect(await codigosCentrosVisibles(u.respVer)).toEqual(['VER'])
  })

  it('el personal de campo de CDMX solo ve CDMX', async () => {
    expect(await codigosCentrosVisibles(u.campoCdmx)).toEqual(['CDMX'])
  })

  it('dirección y admin_app ven los cinco centros', async () => {
    expect(await codigosCentrosVisibles(u.direccion)).toEqual(['CDMX', 'COL', 'TET', 'VCZ', 'VER'])
    expect(await codigosCentrosVisibles(u.admin)).toEqual(['CDMX', 'COL', 'TET', 'VCZ', 'VER'])
  })

  it('solo admin_app y dirección editan centros', async () => {
    const intentoResp = await base.comoUsuario(u.respVer, (tx) =>
      tx.query(`update public.centros set nombre = 'Cambio' where id = $1`, [VER]),
    )
    expect(intentoResp.affectedRows).toBe(0)

    const intentoDir = await base.comoUsuario(u.direccion, (tx) =>
      tx.query(`update public.centros set municipio = 'Municipio de prueba' where id = $1`, [VER]),
    )
    expect(intentoDir.affectedRows).toBe(1)

    const nombre = await base.db.query<{ nombre: string }>('select nombre from public.centros where id = $1', [VER])
    expect(nombre.rows[0]?.nombre).toBe('Veranda')

    await expect(
      base.comoUsuario(u.campoCdmx, (tx) =>
        tx.query(`insert into public.centros (codigo, nombre) values ('COL', 'Otro')`),
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it('una persona desactivada o con membresía vencida no ve ningún centro', async () => {
    const inactiva = await base.crearUsuarioDePrueba('inactiva@ejemplo.test', 'campo', 'VER', { activa: false })
    const vencida = await base.crearUsuarioDePrueba('vencida@ejemplo.test', 'campo', 'VER', {
      desde: '2020-01-01',
      hasta: '2020-12-31',
    })
    expect(await codigosCentrosVisibles(inactiva)).toEqual([])
    expect(await codigosCentrosVisibles(vencida)).toEqual([])
  })
})

describe('personas: cada quien ve a quienes comparten centro', () => {
  it('el responsable de Veranda se ve a sí mismo y a su equipo, no a CDMX', async () => {
    const visibles = await personasVisibles(u.respVer)
    expect(visibles).toContain(u.respVer)
    expect(visibles).toContain(u.campoVer)
    expect(visibles).not.toContain(u.campoCdmx)
    expect(visibles).not.toContain(u.respCdmx)
  })

  it('el personal de campo de CDMX no ve a nadie de Veranda', async () => {
    const visibles = await personasVisibles(u.campoCdmx)
    expect(visibles).toContain(u.campoCdmx)
    expect(visibles).toContain(u.campoCdmx2)
    expect(visibles).not.toContain(u.respVer)
    expect(visibles).not.toContain(u.campoVer)
  })

  it('dirección y admin_app ven a todas las personas', async () => {
    for (const uid of [u.direccion, u.admin]) {
      const visibles = await personasVisibles(uid)
      for (const otra of [u.respVer, u.campoVer, u.campoCdmx, u.respCdmx, u.mvz]) {
        expect(visibles).toContain(otra)
      }
    }
  })

  it('el responsable de Veranda ve las membresías de Veranda, no las de CDMX', async () => {
    const personas = await base.comoUsuario(u.respVer, async (tx) =>
      (await filas<{ persona_id: string }>(tx, 'select persona_id from public.membresias')).map((f) => f.persona_id),
    )
    expect(personas).toContain(u.campoVer)
    expect(personas).not.toContain(u.campoCdmx)
  })
})

describe('membresías y personas: solo admin_app las crea o edita', () => {
  it('nadie se auto-asigna admin_app (ni siquiera dirección)', async () => {
    for (const uid of [u.respVer, u.campoCdmx, u.direccion, u.administracion]) {
      await expect(
        base.comoUsuario(uid, (tx) =>
          tx.query(`insert into public.membresias (persona_id, rol) values ($1, 'admin_app')`, [uid]),
        ),
      ).rejects.toThrow(/row-level security/)
    }
    expect(await rolesDe(u.respVer)).toEqual(['responsable_centro'])
    expect(await rolesDe(u.direccion)).toEqual(['direccion'])
  })

  it('nadie convierte su propia membresía en admin_app', async () => {
    const res = await base.comoUsuario(u.respVer, (tx) =>
      tx.query(`update public.membresias set rol = 'admin_app', centro_id = null where persona_id = $1`, [u.respVer]),
    )
    expect(res.affectedRows).toBe(0)
    expect(await rolesDe(u.respVer)).toEqual(['responsable_centro'])
  })

  it('el responsable no da de alta membresías para otras personas de su centro', async () => {
    await expect(
      base.comoUsuario(u.respVer, (tx) =>
        tx.query(`insert into public.membresias (persona_id, centro_id, rol) values ($1, $2, 'responsable_centro')`, [
          u.campoVer,
          VER,
        ]),
      ),
    ).rejects.toThrow(/row-level security/)
    expect(await rolesDe(u.campoVer)).toEqual(['campo'])
  })

  it('nadie que no sea admin_app borra membresías', async () => {
    const res = await base.comoUsuario(u.direccion, (tx) =>
      tx.query('delete from public.membresias where persona_id = $1', [u.campoVer]),
    )
    expect(res.affectedRows).toBe(0)
    expect(await rolesDe(u.campoVer)).toEqual(['campo'])
  })

  it('nadie que no sea admin_app edita personas ajenas ni la propia', async () => {
    for (const [uid, objetivo] of [
      [u.respVer, u.campoVer],
      [u.direccion, u.campoVer],
      [u.campoVer, u.campoVer],
    ] as const) {
      const res = await base.comoUsuario(uid, (tx) =>
        tx.query(`update public.personas set nombre = 'Cambiado', activa = false where id = $1`, [objetivo]),
      )
      expect(res.affectedRows).toBe(0)
    }
    const persona = await base.db.query<{ nombre: string; activa: boolean }>(
      'select nombre, activa from public.personas where id = $1',
      [u.campoVer],
    )
    expect(persona.rows[0]).toEqual({ nombre: 'campo.veranda', activa: true })
  })

  it('nadie que no sea admin_app crea personas', async () => {
    const cuenta = await base.db.query<{ id: string }>(
      `insert into auth.users (email) values ('nueva.dir@ejemplo.test') returning id`,
    )
    const id = cuenta.rows[0]?.id
    await expect(
      base.comoUsuario(u.direccion, (tx) =>
        tx.query(`insert into public.personas (id, nombre) values ($1, 'Nueva')`, [id]),
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it('admin_app sí da de alta a una persona, le asigna rol y la desactiva', async () => {
    const cuenta = await base.db.query<{ id: string }>(
      `insert into auth.users (email) values ('nueva.campo@ejemplo.test') returning id`,
    )
    const id = cuenta.rows[0]?.id ?? ''
    await base.comoUsuario(u.admin, async (tx) => {
      await tx.query(`insert into public.personas (id, nombre, correo) values ($1, 'Nueva Campo', 'nueva.campo@ejemplo.test')`, [id])
      await tx.query(`insert into public.membresias (persona_id, centro_id, rol) values ($1, $2, 'campo')`, [id, VER])
    })
    expect(await rolesDe(id)).toEqual(['campo'])
    expect(await codigosCentrosVisibles(id)).toEqual(['VER'])

    const res = await base.comoUsuario(u.admin, (tx) => tx.query('update public.personas set activa = false where id = $1', [id]))
    expect(res.affectedRows).toBe(1)
    expect(await codigosCentrosVisibles(id)).toEqual([])
  })

  it('nadie borra personas (ni admin_app): se desactivan', async () => {
    await expect(
      base.comoUsuario(u.admin, (tx) => tx.query('delete from public.personas where id = $1', [u.campoVer])),
    ).rejects.toThrow(/permission denied/)
  })

  it('las columnas comunes las fija la base, no el cliente', async () => {
    await base.comoUsuario(u.admin, (tx) =>
      tx.query(`update public.personas set celular = '5500000000', creado_por = $2 where id = $1`, [u.campoCdmx2, u.campoVer]),
    )
    const res = await base.db.query<{ creado_por: string | null; actualizado_por: string }>(
      'select creado_por, actualizado_por from public.personas where id = $1',
      [u.campoCdmx2],
    )
    expect(res.rows[0]?.actualizado_por).toBe(u.admin)
    expect(res.rows[0]?.creado_por).not.toBe(u.campoVer)
  })
})

describe('anon (sin sesión) no ve nada', () => {
  const tablas = [
    'public.organizaciones',
    'public.personas',
    'public.centros',
    'public.membresias',
    'public.dispositivos',
    'public.auditoria',
    'public.correos_por_dia',
    'finanzas.movimientos_caja',
  ]

  for (const tabla of tablas) {
    it(`no puede leer ${tabla}`, async () => {
      await expect(base.comoAnon((tx) => tx.query(`select * from ${tabla}`))).rejects.toThrow(/permission denied/)
    })
  }

  it('no puede usar las funciones auxiliares ni la RPC de contraseña', async () => {
    await expect(base.comoAnon((tx) => tx.query('select public.es_admin_app()'))).rejects.toThrow(/permission denied/)
    await expect(base.comoAnon((tx) => tx.query(`select public.puedo_ver_centro($1)`, [VER]))).rejects.toThrow(
      /permission denied/,
    )
    await expect(base.comoAnon((tx) => tx.query('select public.marcar_contrasena_cambiada()'))).rejects.toThrow(
      /permission denied/,
    )
  })

  it('no puede insertar centros', async () => {
    await expect(
      base.comoAnon((tx) => tx.query(`insert into public.centros (codigo, nombre) values ('COL', 'X')`)),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('auditoría', () => {
  it('registra quién cambió qué, con el valor anterior y el nuevo', async () => {
    await base.comoUsuario(u.admin, (tx) =>
      tx.query(`update public.personas set celular = '5511111111' where id = $1`, [u.respCdmx]),
    )
    const res = await base.db.query<{ accion: string; persona_id: string; antes: { celular: string | null }; despues: { celular: string } }>(
      `select accion, persona_id, antes, despues from public.auditoria
       where tabla = 'public.personas' and registro_id = $1 and accion = 'update'
       order by fecha desc limit 1`,
      [u.respCdmx],
    )
    expect(res.rows[0]?.accion).toBe('update')
    expect(res.rows[0]?.persona_id).toBe(u.admin)
    expect(res.rows[0]?.antes.celular).toBeNull()
    expect(res.rows[0]?.despues.celular).toBe('5511111111')
  })

  it('solo dirección y admin_app la leen', async () => {
    const contar = (uid: string) =>
      base.comoUsuario(uid, async (tx) => (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.auditoria'))[0]?.n ?? 0)
    expect(await contar(u.direccion)).toBeGreaterThan(0)
    expect(await contar(u.admin)).toBeGreaterThan(0)
    for (const uid of [u.respVer, u.campoCdmx, u.administracion, u.mvz, u.comercial]) {
      expect(await contar(uid)).toBe(0)
    }
  })

  it('nadie inserta, edita ni borra auditoría directamente', async () => {
    for (const uid of [u.direccion, u.admin]) {
      await expect(
        base.comoUsuario(uid, (tx) =>
          tx.query(`insert into public.auditoria (tabla, accion) values ('public.personas', 'update')`),
        ),
      ).rejects.toThrow(/permission denied/)
      await expect(
        base.comoUsuario(uid, (tx) => tx.query(`update public.auditoria set accion = 'delete'`)),
      ).rejects.toThrow(/permission denied/)
      await expect(base.comoUsuario(uid, (tx) => tx.query('delete from public.auditoria'))).rejects.toThrow(
        /permission denied/,
      )
    }
  })
})

describe('finanzas.movimientos_caja (caja chica)', () => {
  let idCampoCdmx = ''

  beforeAll(async () => {
    idCampoCdmx = await capturarCaja(u.campoCdmx, CDMX, 'Caja de prueba campo CDMX')
    await capturarCaja(u.respVer, VER, 'Caja de prueba responsable Veranda')
  })

  it('campo captura en su centro y ve solo lo suyo', async () => {
    expect(await conceptosCajaVisibles(u.campoCdmx)).toEqual(['Caja de prueba campo CDMX'])
    const fila = await base.db.query<{ creado_por: string; responsable_id: string }>(
      'select creado_por, responsable_id from finanzas.movimientos_caja where id = $1',
      [idCampoCdmx],
    )
    expect(fila.rows[0]).toEqual({ creado_por: u.campoCdmx, responsable_id: u.campoCdmx })
  })

  it('otra persona de campo del mismo centro no lo ve', async () => {
    expect(await conceptosCajaVisibles(u.campoCdmx2)).toEqual([])
  })

  it('el responsable de Veranda ve solo lo que capturó', async () => {
    expect(await conceptosCajaVisibles(u.respVer)).toEqual(['Caja de prueba responsable Veranda'])
  })

  it('administración y dirección ven todo', async () => {
    const todo = ['Caja de prueba campo CDMX', 'Caja de prueba responsable Veranda']
    expect(await conceptosCajaVisibles(u.administracion)).toEqual(expect.arrayContaining(todo))
    expect(await conceptosCajaVisibles(u.direccion)).toEqual(expect.arrayContaining(todo))
  })

  it('mvz, comercial y admin_app no ven nada', async () => {
    for (const uid of [u.mvz, u.comercial, u.admin]) {
      expect(await conceptosCajaVisibles(uid)).toEqual([])
    }
  })

  it('mvz y comercial no capturan', async () => {
    for (const uid of [u.mvz, u.comercial]) {
      await expect(capturarCaja(uid, CDMX, 'No debe entrar')).rejects.toThrow(/row-level security/)
    }
  })

  it('campo no captura en un centro que no es el suyo', async () => {
    await expect(capturarCaja(u.campoCdmx, VER, 'Centro ajeno')).rejects.toThrow(/row-level security/)
  })

  it('nadie captura a nombre de otra persona', async () => {
    // PT401: el envío espera en el celular a que vuelva a entrar quien lo capturó (0013).
    await expect(
      base.comoUsuario(u.campoCdmx2, (tx) =>
        tx.query(
          `insert into finanzas.movimientos_caja (centro_id, concepto, categoria, tipo, monto, creado_por)
           values ($1, 'Suplantación', 'insumos', 'gasto', 10, $2)`,
          [CDMX, u.campoCdmx],
        ),
      ),
    ).rejects.toMatchObject({ code: 'PT401' })
    expect(await conceptosCajaVisibles(u.campoCdmx)).toEqual(['Caja de prueba campo CDMX'])
  })

  it('reenviar el mismo UUID no duplica', async () => {
    const reenvio = await base.comoUsuario(u.campoCdmx, (tx) =>
      tx.query(
        `insert into finanzas.movimientos_caja (id, centro_id, concepto, categoria, tipo, monto)
         values ($1, $2, 'Caja de prueba campo CDMX', 'insumos', 'gasto', 150) on conflict (id) do nothing`,
        [idCampoCdmx, CDMX],
      ),
    )
    expect(reenvio.affectedRows).toBe(0)
    const n = await base.db.query<{ n: number }>('select count(*)::int as n from finanzas.movimientos_caja where id = $1', [idCampoCdmx])
    expect(n.rows[0]?.n).toBe(1)
  })

  it('quien capturó no edita; administración sí corrige', async () => {
    const propio = await base.comoUsuario(u.campoCdmx, (tx) =>
      tx.query(`update finanzas.movimientos_caja set monto = 1 where id = $1`, [idCampoCdmx]),
    )
    expect(propio.affectedRows).toBe(0)
    const admin = await base.comoUsuario(u.administracion, (tx) =>
      tx.query(`update finanzas.movimientos_caja set categoria = 'limpieza' where id = $1`, [idCampoCdmx]),
    )
    expect(admin.affectedRows).toBe(1)
  })

  it('nadie borra movimientos (se archivan)', async () => {
    await expect(
      base.comoUsuario(u.direccion, (tx) => tx.query('delete from finanzas.movimientos_caja where id = $1', [idCampoCdmx])),
    ).rejects.toThrow(/permission denied/)
  })

  it('el monto debe ser mayor que cero', async () => {
    await expect(capturarCaja(u.campoCdmx, CDMX, 'Monto cero', '0')).rejects.toThrow(/check constraint/)
  })

  it('la auditoría de finanzas la ve dirección pero no admin_app', async () => {
    const contar = (uid: string) =>
      base.comoUsuario(uid, async (tx) =>
        (await filas<{ n: number }>(tx, `select count(*)::int as n from public.auditoria where tabla = 'finanzas.movimientos_caja'`))[0]?.n ?? 0,
      )
    expect(await contar(u.direccion)).toBeGreaterThan(0)
    expect(await contar(u.admin)).toBe(0)
  })
})

describe('marcar_contrasena_cambiada', () => {
  it('quita la marca solo de la propia cuenta y conserva lo demás', async () => {
    const meta = { must_change_password: true, provider: 'email' }
    const a = await base.crearUsuarioDePrueba('primer.acceso.a@ejemplo.test', 'campo', 'VER', { appMetadata: { provider: 'email' } })
    const b = await base.crearUsuarioDePrueba('primer.acceso.b@ejemplo.test', 'campo', 'VER', { appMetadata: { provider: 'email' } })
    for (const id of [a, b]) await base.db.query('select public.exigir_cambio_de_contrasena($1)', [id])
    // Lo que hace Supabase Auth con updateUser({ password }). Hash inventado.
    await base.db.query(`update auth.users set encrypted_password = 'hash-nuevo-de-prueba' where id = $1`, [a])

    await base.comoUsuario(a, (tx) => tx.query('select public.marcar_contrasena_cambiada()'), meta)

    const res = await base.db.query<{ id: string; raw_app_meta_data: Record<string, unknown> }>(
      'select id, raw_app_meta_data from auth.users where id = any($1::uuid[])',
      [[a, b]],
    )
    const porId = new Map(res.rows.map((f) => [f.id, f.raw_app_meta_data]))
    expect(porId.get(a)).toEqual({ provider: 'email' })
    expect(porId.get(b)).toEqual(meta)
  })

  it('el cliente no puede tocar auth.users directamente', async () => {
    await expect(
      base.comoUsuario(u.campoVer, (tx) =>
        tx.query(`update auth.users set raw_app_meta_data = '{}'::jsonb where id = $1`, [u.campoVer]),
      ),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('dispositivos', () => {
  it('cada quien registra y ve solo sus celulares; admin_app ve todos', async () => {
    await base.comoUsuario(u.campoVer, (tx) =>
      tx.query(`insert into public.dispositivos (persona_id, nombre) values ($1, 'Celular de prueba')`, [u.campoVer]),
    )
    await expect(
      base.comoUsuario(u.campoVer, (tx) =>
        tx.query(`insert into public.dispositivos (persona_id, nombre) values ($1, 'Ajeno')`, [u.campoCdmx]),
      ),
    ).rejects.toThrow(/row-level security/)

    const contar = (uid: string) =>
      base.comoUsuario(uid, async (tx) => (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.dispositivos'))[0]?.n ?? 0)
    expect(await contar(u.campoVer)).toBe(1)
    expect(await contar(u.respVer)).toBe(0)
    expect(await contar(u.admin)).toBe(1)
  })
})

describe('funciones nuevas: anon no las hereda', () => {
  it('una función creada después de las migraciones no la puede ejecutar anon', async () => {
    await base.db.exec(`
      create function public.rpc_temporal_prueba() returns int
      language sql security definer set search_path = '' as $$ select 1 $$;`)
    try {
      const res = await base.db.query<{ anon: boolean; publico: boolean }>(`
        select has_function_privilege('anon', 'public.rpc_temporal_prueba()', 'execute') as anon,
               exists (
                 select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                 where p.oid = 'public.rpc_temporal_prueba()'::regprocedure and a.grantee = 0
               ) as publico`)
      expect(res.rows[0]).toEqual({ anon: false, publico: false })
      await expect(base.comoAnon((tx) => tx.query('select public.rpc_temporal_prueba()'))).rejects.toThrow(
        /permission denied/,
      )
    } finally {
      await base.db.exec('drop function public.rpc_temporal_prueba()')
    }
  })
})

describe('fechas: «hoy» es el de México, no el del servidor', () => {
  it('hoy_mx() usa la zona de la Ciudad de México', async () => {
    const res = await base.db.query<{ igual: boolean }>(
      `select public.hoy_mx() = (now() at time zone 'America/Mexico_City')::date as igual`,
    )
    expect(res.rows[0]?.igual).toBe(true)
  })

  it('la membresía nueva empieza hoy en México y una que empieza mañana aún no da acceso', async () => {
    const hoy = await base.crearUsuarioDePrueba('empieza.hoy@ejemplo.test', 'campo', 'VER')
    const fila = await base.db.query<{ igual: boolean }>(
      'select desde = public.hoy_mx() as igual from public.membresias where persona_id = $1',
      [hoy],
    )
    expect(fila.rows[0]?.igual).toBe(true)
    expect(await codigosCentrosVisibles(hoy)).toEqual(['VER'])

    const manana = await base.crearUsuarioDePrueba('empieza.manana@ejemplo.test', 'campo', 'VER')
    await base.db.query('update public.membresias set desde = public.hoy_mx() + 1 where persona_id = $1', [manana])
    expect(await codigosCentrosVisibles(manana)).toEqual([])
  })

  it('la caja chica sin fecha queda con la fecha de México', async () => {
    const id = await capturarCaja(u.campoVer, VER, 'Caja de prueba fecha')
    const res = await base.db.query<{ igual: boolean }>(
      'select fecha = public.hoy_mx() as igual from finanzas.movimientos_caja where id = $1',
      [id],
    )
    expect(res.rows[0]?.igual).toBe(true)
  })
})

describe('admin_app no puede darse roles ni llegar a los montos', () => {
  let adminDir = ''

  beforeAll(async () => {
    adminDir = await base.crearUsuarioDePrueba('admin.direccion@ejemplo.test', 'admin_app', null)
    await base.agregarMembresia(adminDir, 'direccion', null)
  })

  it('admin_app no se asigna administración, dirección ni ningún otro rol a sí mismo', async () => {
    for (const rol of ['administracion', 'direccion', 'mvz']) {
      await expect(
        base.comoUsuario(u.admin, (tx) =>
          tx.query(`insert into public.membresias (persona_id, rol) values ($1, $2::public.rol_app)`, [u.admin, rol]),
        ),
      ).rejects.toThrow(/row-level security/)
    }
    await expect(
      base.comoUsuario(u.admin, (tx) =>
        tx.query(`insert into public.membresias (persona_id, centro_id, rol) values ($1, $2, 'campo')`, [u.admin, VER]),
      ),
    ).rejects.toThrow(/row-level security/)
    expect(await rolesDe(u.admin)).toEqual(['admin_app'])
    expect(await conceptosCajaVisibles(u.admin)).toEqual([])
  })

  it('admin_app no convierte su membresía en administración', async () => {
    const res = await base.comoUsuario(u.admin, (tx) =>
      tx.query(`update public.membresias set rol = 'administracion' where persona_id = $1`, [u.admin]),
    )
    expect(res.affectedRows).toBe(0)
    expect(await rolesDe(u.admin)).toEqual(['admin_app'])
  })

  it('admin_app sin dirección no da ni toca roles de dirección o administración a otros', async () => {
    const otra = await base.crearUsuarioDePrueba('otra.persona@ejemplo.test', 'campo', 'CDMX')
    await expect(
      base.comoUsuario(u.admin, (tx) =>
        tx.query(`insert into public.membresias (persona_id, rol) values ($1, 'administracion')`, [otra]),
      ),
    ).rejects.toThrow(/row-level security/)
    const res = await base.comoUsuario(u.admin, (tx) =>
      tx.query(`update public.membresias set hasta = '2020-01-01', desde = '2020-01-01' where persona_id = $1`, [
        u.direccion,
      ]),
    )
    expect(res.affectedRows).toBe(0)
    expect(await rolesDe(otra)).toEqual(['campo'])
  })

  it('admin_app que además es dirección de red sí asigna administración a otra persona', async () => {
    const nueva = await base.crearUsuarioDePrueba('nueva.administracion@ejemplo.test', 'formacion', 'VER')
    await base.comoUsuario(adminDir, (tx) =>
      tx.query(`insert into public.membresias (persona_id, rol) values ($1, 'administracion')`, [nueva]),
    )
    expect(await rolesDe(nueva)).toEqual(['formacion', 'administracion'].sort())
  })

  it('ni siquiera admin_app con dirección se edita a sí mismo', async () => {
    await expect(
      base.comoUsuario(adminDir, (tx) =>
        tx.query(`insert into public.membresias (persona_id, rol) values ($1, 'administracion')`, [adminDir]),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('dirección ligada a un solo centro', () => {
  it('no lee la auditoría (vería montos de otros centros) y en caja solo ve su centro', async () => {
    const dirCdmx = await base.crearUsuarioDePrueba('direccion.cdmx@ejemplo.test', 'direccion', 'CDMX')
    await capturarCaja(u.respVer, VER, 'Caja de prueba Veranda para auditoría', '321.00')
    const auditoria = await base.comoUsuario(dirCdmx, async (tx) =>
      (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.auditoria'))[0]?.n ?? -1,
    )
    expect(auditoria).toBe(0)
    const centrosCaja = await base.comoUsuario(dirCdmx, async (tx) =>
      (await filas<{ centro_id: string }>(tx, 'select distinct centro_id from finanzas.movimientos_caja')).map((f) => f.centro_id),
    )
    expect(centrosCaja).not.toContain(VER)
  })
})

describe('persona desactivada', () => {
  it('deja de ver lo que capturó, sus membresías y sus celulares', async () => {
    const baja = await base.crearUsuarioDePrueba('baja.caja@ejemplo.test', 'campo', 'VER')
    await capturarCaja(baja, VER, 'Caja de prueba antes de la baja', '99.00')
    await base.comoUsuario(baja, (tx) =>
      tx.query(`insert into public.dispositivos (persona_id, nombre) values ($1, 'Celular de prueba baja')`, [baja]),
    )
    expect(await conceptosCajaVisibles(baja)).toEqual(['Caja de prueba antes de la baja'])

    await base.comoUsuario(u.admin, (tx) => tx.query('update public.personas set activa = false where id = $1', [baja]))

    expect(await conceptosCajaVisibles(baja)).toEqual([])
    const propio = await base.comoUsuario(baja, async (tx) => ({
      membresias: (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.membresias'))[0]?.n,
      dispositivos: (await filas<{ n: number }>(tx, 'select count(*)::int as n from public.dispositivos'))[0]?.n,
      persona: (await filas<{ activa: boolean }>(tx, 'select activa from public.personas'))[0]?.activa,
    }))
    // Solo ve su propia fila de persona (para que la app le diga que está desactivada).
    expect(propio).toEqual({ membresias: 0, dispositivos: 0, persona: false })
    await expect(
      base.comoUsuario(baja, (tx) =>
        tx.query(`insert into public.dispositivos (persona_id, nombre) values ($1, 'Otro celular')`, [baja]),
      ),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('cambio obligatorio de contraseña: lo revisa la base', () => {
  async function crearConContrasenaTemporal(email: string): Promise<string> {
    const uid = await base.crearUsuarioDePrueba(email, 'campo', 'VER')
    // Hash inventado: el harness no usa contraseñas reales.
    await base.db.query(`update auth.users set encrypted_password = 'hash-temporal-de-prueba' where id = $1`, [uid])
    await base.db.query('select public.exigir_cambio_de_contrasena($1)', [uid])
    return uid
  }

  async function metadatos(uid: string): Promise<Record<string, unknown>> {
    const res = await base.db.query<{ raw_app_meta_data: Record<string, unknown> }>(
      'select raw_app_meta_data from auth.users where id = $1',
      [uid],
    )
    return res.rows[0]?.raw_app_meta_data ?? {}
  }

  it('no quita la marca si la contraseña sigue siendo la temporal', async () => {
    const uid = await crearConContrasenaTemporal('temporal.sin.cambio@ejemplo.test')
    expect(await metadatos(uid)).toEqual({ must_change_password: true })
    await expect(
      base.comoUsuario(uid, (tx) => tx.query('select public.marcar_contrasena_cambiada()')),
    ).rejects.toThrow(/sigue siendo la temporal/)
    expect(await metadatos(uid)).toEqual({ must_change_password: true })
  })

  it('quita la marca cuando la contraseña ya cambió y borra la huella', async () => {
    const uid = await crearConContrasenaTemporal('temporal.con.cambio@ejemplo.test')
    // Lo que hace Supabase Auth con updateUser({ password }).
    await base.db.query(`update auth.users set encrypted_password = 'hash-nuevo-de-prueba' where id = $1`, [uid])
    await base.comoUsuario(uid, (tx) => tx.query('select public.marcar_contrasena_cambiada()'))
    expect(await metadatos(uid)).toEqual({})
    const huellas = await base.db.query<{ n: number }>(
      'select count(*)::int as n from public.contrasenas_temporales where persona_id = $1',
      [uid],
    )
    expect(huellas.rows[0]?.n).toBe(0)
  })

  it('la app no puede marcar cuentas ni leer las huellas', async () => {
    await expect(
      base.comoUsuario(u.admin, (tx) => tx.query('select public.exigir_cambio_de_contrasena($1)', [u.campoVer])),
    ).rejects.toThrow(/permission denied/)
    await expect(
      base.comoUsuario(u.admin, (tx) => tx.query('select * from public.contrasenas_temporales')),
    ).rejects.toThrow(/permission denied/)
    await expect(base.comoAnon((tx) => tx.query('select * from public.contrasenas_temporales'))).rejects.toThrow(
      /permission denied/,
    )
  })
})
