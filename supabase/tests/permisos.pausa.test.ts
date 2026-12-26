// @vitest-environment node
/**
 * Cuenta en pausa (0013): con contraseña temporal pendiente o desactivada no se reconoce ningún rol, y
 * los envíos (captura, caja chica y foto) responden un error que la app reintenta.
 *
 * Una sola base para el archivo, salvo dos grupos que usan la suya: el que recorre todas las tablas y el
 * del regreso de emergencia, que cambia funciones.
 * Cada prueba recibe personas recién creadas.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { crearBaseDePrueba, type BaseDePrueba, type CodigoCentro, type RolApp } from './harness'

const RAIZ = fileURLToPath(new URL('../../', import.meta.url))
// Parvada reproductora de Veranda (supabase/seed/demo.sql, inventada).
const PARVADA_VER = 'de000000-0000-4000-8000-000000000301'
/** Turno para cambiar cuentas, con su modo: dos compartidos no se esperarían. */
const TURNOS = `select classid::text, objid::text, objsubid, mode from pg_locks where locktype = 'advisory' order by 1, 2`
const LAS_TRES_OK = ['ok', 'ok', 'ok']
const LAS_TRES_EN_PAUSA = ['PT401', 'PT401', '55P03']

let base: BaseDePrueba
let VER = ''
let plantilla: { id: string; version: number }
/** Campo en Veranda. */
let ana = ''
let beto = ''
let comercial = ''
let ronda = 0

// --- Preparar -----------------------------------------------------------------

async function abrir(): Promise<BaseDePrueba> {
  const nueva = await crearBaseDePrueba({ demo: true })
  VER = await nueva.idCentro('VER')
  plantilla = (await nueva.db.query<{ id: string; version: number }>(`select id, version from public.plantillas_rutina where vigente and codigo = 'R-01'`)).rows[0]!
  return nueva
}
const crear = (nombre: string, rol: RolApp, centro: CodigoCentro | null) => base.crearUsuarioDePrueba(`${nombre}.${ronda}@ejemplo.test`, rol, centro, { nombre })
async function crearPersonas(): Promise<void> {
  ronda += 1
  ana = await crear('ana', 'campo', 'VER')
  beto = await crear('beto', 'campo', 'VER')
  comercial = await crear('comercial', 'comercial', null)
}

/** El grupo trabaja en su propia base; al terminar vuelve la del archivo. */
function enSuPropiaBase(): void {
  let anterior: BaseDePrueba
  beforeAll(async () => {
    anterior = base
    base = await abrir()
  })
  afterAll(async () => {
    await base.cerrar()
    base = anterior
  })
}

const aplicarArchivo = async (ruta: string) => base.db.exec(readFileSync(`${RAIZ}${ruta}`, 'utf8'))
/** Bloque de SQL de supabase/APLICAR.md que contiene todos esos textos, con los datos de prueba puestos. */
function bloqueDeAplicar(textos: string[], cambios: Record<string, string>): string {
  const bloques = [...readFileSync(`${RAIZ}supabase/APLICAR.md`, 'utf8').matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]!)
  const elegidos = bloques.filter((b) => textos.every((t) => b.includes(t)))
  expect(elegidos, textos.join(' + ')).toHaveLength(1)
  return Object.entries(cambios).reduce((sql, [de, a]) => sql.replaceAll(de, a), elegidos[0]!)
}

/** Lo que hace Supabase Auth con updateUser({ password }). Huellas inventadas. */
const ponerHuellaDeAuth = (persona: string, huella: string) => base.db.query('update auth.users set encrypted_password = $2 where id = $1', [persona, huella])
/** Contraseña temporal puesta hace esos días. */
async function temporal(persona: string, dias = 0): Promise<void> {
  await ponerHuellaDeAuth(persona, 'hash-temporal')
  await base.db.query('select public.exigir_cambio_de_contrasena($1)', [persona])
  await base.db.query('update public.contrasenas_temporales set creado_en = now() - make_interval(days => $2::int) where persona_id = $1', [persona, dias])
}
const borrarHuella = (persona: string) => base.db.query('delete from public.contrasenas_temporales where persona_id = $1', [persona])
const marcar = (persona: string) => base.comoUsuario(persona, (tx) => tx.query('select public.marcar_contrasena_cambiada()'))
/** La hora actual en segundos, como la lleva el token. */
const ahora = () => Math.floor(Date.now() / 1000)
/** Corre sql con la sesión de esa persona y con ese amr en el token (con qué se abrió la sesión). */
const conAmr = <T>(persona: string, amr: unknown, sql: string) => base.comoUsuario(persona, (tx) => tx.query<T>(sql), {}, { amr })
const marcarCon = (persona: string, amr: unknown) => conAmr(persona, amr, 'select public.marcar_contrasena_cambiada()')
async function cambiarContrasena(persona: string): Promise<void> {
  await ponerHuellaDeAuth(persona, 'hash-nuevo')
  await marcar(persona)
}
const pausar = (persona: string, causa: string) =>
  causa === 'temporal' ? temporal(persona) : base.db.query('update public.personas set activa = false where id = $1', [persona])
async function poner(persona: string, causa: string): Promise<void> {
  await base.db.query('update public.personas set activa = true where id = $1', [persona])
  await borrarHuella(persona)
  await base.db.query(`update auth.users set raw_app_meta_data = raw_app_meta_data - 'must_change_password' where id = $1`, [persona])
  if (causa === 'temporal' || causa === 'marca sin huella' || causa === 'huella sin marca') await temporal(persona)
  if (causa === 'marca sin huella') await borrarHuella(persona)
  if (causa === 'huella sin marca') await base.db.query(`update auth.users set raw_app_meta_data = '{}' where id = $1`, [persona])
  if (causa === 'desactivada') await pausar(persona, causa)
}

// --- Hacer (con la sesión de alguien) -----------------------------------------

/** 'ok' o el código de error de PostgreSQL. */
const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(
    () => 'ok',
    (error: { code?: string }) => error.code ?? String(error),
  )
const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows
const contar = async (yo: string, tabla: string) => (await consultar<{ n: number }>(yo, `select count(*)::int as n from public.${tabla}`))[0]!.n
const tengoRol = async (yo: string, rol: RolApp) => (await consultar<{ r: boolean }>(yo, 'select public.tengo_rol(array[$1]::public.rol_app[]) as r', [rol]))[0]!.r
const estado = async (yo: string) => (await consultar<{ e: { estado: string; contrasena_vencida: boolean } }>(yo, 'select public.mi_estado_de_acceso() as e'))[0]!.e
const estadoCon = async (yo: string, amr: unknown) => (await conAmr<{ e: Record<string, unknown> }>(yo, amr, 'select public.mi_estado_de_acceso() as e')).rows[0]!.e
/** cuenta_habilitada() no se da a nadie: se llama con los datos de la sesión, pero sin cambiar de rol. */
const habilitada = (yo: string) =>
  base.db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' })])
    return (await tx.query<{ r: boolean }>('select public.cuenta_habilitada() as r')).rows[0]!.r
  })

/** Las seis funciones de roles con la sesión de quien es de campo en Veranda, MVZ de red y de una organización. */
const lasSeis = async (yo: string, organizacion: string) =>
  Object.values(
    (
      await consultar<Record<string, boolean>>(
        yo,
        `select public.mi_persona_id() is not null as a, public.tengo_rol(array['campo']::public.rol_app[]) as b,
                public.tengo_rol_de_red(array['mvz']::public.rol_app[]) as c, public.puedo_ver_centro($1) as d,
                public.tengo_rol_en_centro($1, array['campo']::public.rol_app[]) as e, public.pertenezco_a_organizacion($2) as f`,
        [VER, organizacion],
      )
    )[0]!,
  )
/** Le da a una persona de campo los otros dos roles que revisa lasSeis(). Regresa la organización. */
async function darLosOtrosRoles(persona: string): Promise<string> {
  const organizacion = (await base.db.query<{ id: string }>('select id from public.organizaciones limit 1')).rows[0]!.id
  await base.agregarMembresia(persona, 'mvz', null)
  await base.agregarMembresia(persona, 'cliente_usuario', null, { organizacionId: organizacion })
  return organizacion
}

const datosDeCaptura = (autor?: string) => ({
  id: randomUUID(),
  centro_id: VER,
  plantilla_id: plantilla.id,
  plantilla_version: plantilla.version,
  parvada_id: PARVADA_VER,
  datos: { parvada: PARVADA_VER, hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 0, mortalidad_machos: 0 },
  ...(autor ? { autor_id: autor } : {}),
})
const captura = (yo: string, autor?: string) => consultar(yo, 'select public.enviar_captura($1::text::jsonb)', [JSON.stringify(datosDeCaptura(autor))])
const interna = (yo: string) => consultar(yo, 'select public.enviar_captura_interna($1::text::jsonb)', [JSON.stringify(datosDeCaptura())])
/** Como la app: insert … on conflict do nothing, con creado_por solo si se conoce al autor. */
const caja = (yo: string, autor?: string, id: string = randomUUID()) =>
  consultar(
    yo,
    `insert into finanzas.movimientos_caja (id, centro_id, concepto, categoria, tipo, monto${autor ? ', creado_por' : ''})
     values ($1, $2, 'Prueba inventada', 'insumos', 'gasto', 1${autor ? ', $3' : ''}) on conflict (id) do nothing`,
    autor ? [id, VER, autor] : [id, VER],
  )
const foto = (yo: string, autor?: string, bucket = 'evidencias') =>
  consultar(yo, 'insert into storage.objects (bucket_id, name, user_metadata) values ($1, $2, $3::text::jsonb)', [
    bucket,
    `${VER}/2026-12/${randomUUID()}.jpg`,
    autor ? JSON.stringify({ autor_id: autor }) : null,
  ])
const enviarLasTres = async (yo: string, autor?: string) => [await codigo(captura(yo, autor)), await codigo(caja(yo, autor)), await codigo(foto(yo, autor))]
const fotosPropias = async (yo: string) => (await consultar(yo, 'select 1 from storage.objects where owner = $1', [yo])).length

beforeAll(async () => {
  base = await abrir()
})
afterAll(async () => {
  await base?.cerrar()
})
beforeEach(crearPersonas)

describe('contraseña temporal pendiente', () => {
  it('no se reconoce ningún rol ni se lee nada; al cambiarla vuelve', async () => {
    const tarea = 'insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, parvada_id)'
    await base.db.query(`${tarea} select public.id_tarea($1, 'R-01', public.hoy_mx(), $4), $1, $2, $3, public.hoy_mx(), $4 on conflict (id) do nothing`, [VER, plantilla.id, plantilla.version, PARVADA_VER])
    await captura(ana)
    const tablas = ['membresias', 'centros', 'tareas_rutina', 'capturas']
    for (const t of tablas) expect(await contar(ana, t), t).toBeGreaterThan(0)

    await temporal(ana)
    expect(await consultar(ana, 'select public.mi_persona_id() as id')).toEqual([{ id: null }])
    for (const t of tablas) expect(await contar(ana, t), t).toBe(0)

    await cambiarContrasena(ana)
    for (const t of tablas) expect(await contar(ana, t), t).toBeGreaterThan(0)
  })

  it('una temporal de 7 días o más, o una marca sin huella, no se acepta aunque la contraseña ya sea otra', async () => {
    await temporal(ana, 8)
    expect(await codigo(marcar(ana))).toBe('MU002')
    await ponerHuellaDeAuth(ana, 'hash-nuevo')
    expect(await codigo(marcar(ana))).toBe('MU002')
    await borrarHuella(ana)
    await expect(marcar(ana)).rejects.toMatchObject({ code: 'MU002', message: 'Pide otra contraseña temporal a quien administra la app.' })
    expect((await estado(ana)).estado).toBe('contrasena_temporal')

    // El límite es el mismo que muestra mi_estado_de_acceso().
    await temporal(ana, 7)
    expect((await estado(ana)).contrasena_vencida).toBe(true)
    await ponerHuellaDeAuth(ana, 'hash-nuevo')
    expect(await codigo(marcar(ana))).toBe('MU002')

    await temporal(ana, 6)
    expect(await codigo(marcar(ana))).toBe('MU001')
    await cambiarContrasena(ana)
    expect(await estado(ana)).toMatchObject({ estado: 'activa', contrasena_vencida: false })
  })

  const codigoReciente = () => [{ method: 'otp', timestamp: ahora() }]
  it('con un código, una temporal vencida sí se puede cambiar', async () => {
    await temporal(ana, 8)
    expect(await estadoCon(ana, codigoReciente())).toMatchObject({ estado: 'contrasena_temporal', contrasena_vence_en: null, contrasena_vencida: false })
    expect(await codigo(marcarCon(ana, codigoReciente()))).toBe('MU001') // todavía es la temporal
    await ponerHuellaDeAuth(ana, 'hash-nuevo')
    expect(await codigo(marcarCon(ana, codigoReciente()))).toBe('ok')
    expect((await estado(ana)).estado).toBe('activa')
  })

  it.each([
    ['contraseña', () => [{ method: 'password', timestamp: ahora() }]],
    ['sin amr', () => undefined],
    ['nulo', () => null],
    ['lista de textos', () => ['otp']],
    ['hora como texto', () => [{ method: 'otp', timestamp: String(ahora()) }]],
    ['código anterior a la temporal', () => [{ method: 'otp', timestamp: ahora() - 9 * 86_400 }]],
  ])('con %s, la temporal vencida pide otra', async (_caso, amr) => {
    await temporal(ana, 8)
    await ponerHuellaDeAuth(ana, 'hash-nuevo')
    expect(await codigo(marcarCon(ana, amr()))).toBe('MU002')
  })

  it('una marca sin huella pide otra también con código', async () => {
    await temporal(ana)
    await borrarHuella(ana)
    expect(await codigo(marcarCon(ana, codigoReciente()))).toBe('MU002')
  })

  it('otra temporal sin haber cambiado la primera reemplaza su huella y su fecha', async () => {
    await temporal(ana, 8)
    await ponerHuellaDeAuth(ana, 'hash-temporal-2')
    await base.db.query('select public.exigir_cambio_de_contrasena($1)', [ana])
    expect((await estado(ana)).contrasena_vencida).toBe(false)
    expect(await codigo(marcar(ana))).toBe('MU001')
    await cambiarContrasena(ana)
    expect((await estado(ana)).estado).toBe('activa')
  })

  it('con dos personas en pausa, el cambio de una no toca a la otra', async () => {
    await temporal(ana)
    await temporal(beto)
    await cambiarContrasena(ana)
    expect([(await estado(ana)).estado, (await estado(beto)).estado]).toEqual(['activa', 'contrasena_temporal'])
    // Beto conserva su marca y su huella: con la misma contraseña sigue sin aceptarse.
    const { rows } = await base.db.query(`select raw_app_meta_data ->> 'must_change_password' as marca from auth.users where id = $1`, [beto])
    expect(rows).toEqual([{ marca: 'true' }])
    expect(await codigo(marcar(beto))).toBe('MU001')
  })

  it('sin contraseña temporal, marcar_contrasena_cambiada() no cambia nada', async () => {
    expect(await codigo(marcar(ana))).toBe('ok')
    expect(await contar(ana, 'membresias')).toBeGreaterThan(0)
  })

  it('quien administra tampoco tiene roles, y la cambia con esa misma sesión', async () => {
    const admin = await crear('admin', 'admin_app', null)
    await temporal(admin)
    expect(await tengoRol(admin, 'admin_app')).toBe(false)
    expect(await codigo(marcar(admin))).toBe('MU001')
    await cambiarContrasena(admin)
    expect(await tengoRol(admin, 'admin_app')).toBe(true)
  })

  it('poner y cambiar una contraseña temporal toman el mismo turno que guardar_membresias(), antes de escribir', async () => {
    const jefa = await crear('jefa', 'direccion', null)
    await base.agregarMembresia(jefa, 'admin_app', null)
    const deAna = JSON.stringify([{ rol: 'campo', centro_id: VER }])
    const esperado = await base.comoUsuario(jefa, async (tx) => {
      await tx.query('select public.guardar_membresias($1, $2::text::jsonb, $2::text::jsonb)', [ana, deAna])
      return (await tx.query(TURNOS)).rows
    })
    expect(esperado).toEqual([expect.objectContaining({ mode: 'ExclusiveLock' })])

    await temporal(beto)
    await ponerHuellaDeAuth(beto, 'hash-nuevo')
    await base.db.transaction(async (tx) => {
      // Si al escribir en auth.users todavía no hay turno, falla.
      await tx.exec(`
        create function pg_temp.con_turno() returns trigger language plpgsql as $$
        begin
          if not exists (select 1 from pg_locks where locktype = 'advisory') then raise exception 'sin turno'; end if;
          return new;
        end $$;
        create trigger prueba_con_turno before update on auth.users for each row execute function pg_temp.con_turno();`)
      await tx.query('select public.exigir_cambio_de_contrasena($1)', [ana])
      expect((await tx.query(TURNOS)).rows).toEqual(esperado)
      await tx.rollback()
    })
    expect(
      await base.comoUsuario(beto, async (tx) => {
        await tx.query('select public.marcar_contrasena_cambiada()')
        return (await tx.query(TURNOS)).rows
      }),
    ).toEqual(esperado)
  })

  it('al cambiar la contraseña temporal el turno se toma antes de la primera lectura', async () => {
    await temporal(ana)
    await ponerHuellaDeAuth(ana, 'hash-nuevo')
    await base.db.transaction(async (tx) => {
      // Las dos tablas que lee, vistas a través de una revisión: leerlas sin turno falla.
      await tx.exec(`
        create function public.prueba_con_turno() returns boolean language plpgsql volatile as $$
        begin
          if not exists (select 1 from pg_locks where locktype = 'advisory') then raise exception 'lectura sin turno'; end if;
          return true;
        end $$;
        alter table public.contrasenas_temporales rename to prueba_temporales;
        create view public.contrasenas_temporales as select * from public.prueba_temporales where public.prueba_con_turno();
        alter table auth.users rename to prueba_users;
        create view auth.users as select * from auth.prueba_users where public.prueba_con_turno();`)
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ana, role: 'authenticated' })])
      await tx.query('select public.marcar_contrasena_cambiada()')
      expect((await tx.query('select 1 from public.prueba_temporales where persona_id = $1', [ana])).rows).toEqual([])
      await tx.rollback()
    })
  })
})

describe('las funciones de roles y cuenta_habilitada()', () => {
  it('siempre dicen lo mismo', async () => {
    const org = await darLosOtrosRoles(ana)
    for (const causa of ['activa', 'temporal', 'marca sin huella', 'huella sin marca', 'desactivada', 'activa']) {
      await poner(ana, causa)
      const puede = await habilitada(ana)
      expect(puede, causa).toBe(causa === 'activa')
      expect(await lasSeis(ana, org), causa).toEqual(Array(6).fill(puede))
    }
  })

  it('un rol que terminó ayer o que empieza mañana no cuenta', async () => {
    const org = await darLosOtrosRoles(ana)
    expect(await lasSeis(ana, org)).toEqual(Array(6).fill(true))
    for (const [caso, desde, hasta] of [['terminó ayer', -9, -1], ['empieza mañana', 1, null]] as const) {
      await base.db.query('update public.membresias set desde = public.hoy_mx() + $2::int, hasta = public.hoy_mx() + $3::int where persona_id = $1', [ana, desde, hasta])
      // La cuenta sigue activa: solo mi_persona_id(), que no lee membresías, responde.
      expect(await lasSeis(ana, org), caso).toEqual([true, false, false, false, false, false])
    }
  })

  it('conservan cómo corren y quién las llama; las internas no se dan a nadie', async () => {
    const { rows } = await base.db.query<{ f: string; corre: string; sesion: boolean; visitante: boolean }>(
      `select p.oid::regprocedure::text as f,
              concat_ws(' ', p.provolatile, case when p.prosecdef then 'definer' else 'invoker' end, array_to_string(p.proconfig, ',')) as corre,
              has_function_privilege('authenticated', p.oid, 'execute') as sesion, has_function_privilege('anon', p.oid, 'execute') as visitante
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'finanzas')
          and p.proname in ('mi_persona_id', 'tengo_rol', 'tengo_rol_de_red', 'puedo_ver_centro', 'tengo_rol_en_centro', 'pertenezco_a_organizacion',
                            'cuenta_habilitada', 'exigir_envio', 'exigir_envio_de', 'enviar_captura', 'enviar_captura_interna', 'revisar_autor_de_caja',
                            'marcar_contrasena_cambiada', 'exigir_cambio_de_contrasena')
        order by p.proname`,
    )
    const fila = (f: string, volatil: string, sesion: boolean) => ({ f, corre: `${volatil} definer search_path=""`, sesion, visitante: false })
    expect(rows).toEqual([
      fila('cuenta_habilitada()', 's', false),
      fila('enviar_captura(jsonb)', 'v', true),
      fila('enviar_captura_interna(jsonb)', 'v', false),
      fila('exigir_cambio_de_contrasena(uuid)', 'v', false),
      fila('exigir_envio(uuid,text)', 's', false),
      fila('exigir_envio_de(jsonb,text)', 's', true),
      fila('marcar_contrasena_cambiada()', 'v', true),
      fila('mi_persona_id()', 's', true),
      fila('pertenezco_a_organizacion(uuid)', 's', true),
      fila('puedo_ver_centro(uuid)', 's', true),
      fila('finanzas.revisar_autor_de_caja()', 'v', false),
      fila('tengo_rol(rol_app[])', 's', true),
      fila('tengo_rol_de_red(rol_app[])', 's', true),
      fila('tengo_rol_en_centro(uuid,rol_app[])', 's', true),
    ])
  })
})

describe('envíos según el estado de la cuenta', () => {
  it.each(['temporal', 'desactivada'])('con la cuenta %s los tres envíos responden con un error que se reintenta', async (causa) => {
    await pausar(ana, causa)
    expect(await enviarLasTres(ana)).toEqual(LAS_TRES_EN_PAUSA)
    expect(await enviarLasTres(ana, ana)).toEqual(LAS_TRES_EN_PAUSA)
  })

  it('reenviar en pausa un movimiento que ya se guardó también se reintenta', async () => {
    const id = randomUUID()
    expect(await codigo(caja(ana, ana, id))).toBe('ok')
    await temporal(ana)
    expect(await codigo(caja(ana, ana, id))).toBe('PT401')
    await cambiarContrasena(ana)
    expect(await codigo(caja(ana, ana, id))).toBe('ok')
  })

  it('el autor debe ser quien tiene la sesión; sin autor se acepta', async () => {
    expect(await enviarLasTres(ana, beto)).toEqual(LAS_TRES_EN_PAUSA)
    expect(await enviarLasTres(ana)).toEqual(LAS_TRES_OK)
    expect(await enviarLasTres(ana, ana)).toEqual(LAS_TRES_OK)
  })

  it('un autor que viene pero no se entiende espera, no cuenta como «sin autor»; vacío o nulo sí', async () => {
    const enviar = async (autor_id: unknown) => [
      await codigo(consultar(ana, 'select public.enviar_captura($1::text::jsonb)', [JSON.stringify({ ...datosDeCaptura(), autor_id })])),
      await codigo(
        consultar(ana, `insert into storage.objects (bucket_id, name, user_metadata) values ('evidencias', $1, $2::text::jsonb)`, [
          `${VER}/2026-12/${randomUUID()}.jpg`,
          JSON.stringify({ autor_id }),
        ]),
      ),
    ]
    for (const autor of [ana.replaceAll('-', ''), `${ana} `, `${ana}\n`, ' ', 'null', 7, true, { id: ana }, [ana], []]) {
      expect(await enviar(autor), JSON.stringify(autor)).toEqual(['PT401', '55P03'])
    }
    for (const autor of [null, '', undefined, ana, ana.toUpperCase()]) expect(await enviar(autor), JSON.stringify(autor)).toEqual(['ok', 'ok'])
  })

  it('una cuenta activa sin permiso de captura sigue recibiendo 42501', async () => {
    expect(await enviarLasTres(comercial)).toEqual(['42501', '42501', '42501'])
  })

  it('las fotos solo van al bucket evidencias', async () => {
    await base.db.query(`insert into storage.buckets (id, name) values ('otro', 'otro') on conflict do nothing`)
    expect(await codigo(foto(ana, ana, 'otro'))).toBe('42501')
  })

  it('una persona en pausa no ve ni sus propias fotos', async () => {
    await foto(ana)
    expect(await fotosPropias(ana)).toBe(1)
    await temporal(ana)
    expect(await fotosPropias(ana)).toBe(0)
    await cambiarContrasena(ana)
    expect(await fotosPropias(ana)).toBe(1)
    await pausar(ana, 'desactivada')
    expect(await fotosPropias(ana)).toBe(0)
  })

  it('la política de lectura de fotos pregunta por la persona una vez por consulta, no por fila', async () => {
    const plan = (await consultar<Record<string, string>>(ana, 'explain (verbose, costs off) select name from storage.objects')).map((f) => Object.values(f)[0]!.trim())
    expect(plan.some((l) => l.startsWith('Output:') && l.includes('mi_persona_id()'))).toBe(true)
    const filtro = plan.filter((l) => l.startsWith('Filter:'))
    expect(filtro).toHaveLength(1)
    expect(filtro[0]).toContain('owner')
    expect(filtro[0]).not.toContain('mi_persona_id')
  })

  it('nadie llama directo a enviar_captura_interna', async () => {
    expect(await codigo(interna(ana))).toBe('42501')
    const { rows } = await base.db.query<{ r: boolean }>(`select has_function_privilege('service_role', 'public.enviar_captura_interna(jsonb)', 'execute') as r`)
    expect(rows).toEqual([{ r: false }])
  })

  it('sin sesión (llave de servicio y SQL Editor) la caja chica se guarda igual', async () => {
    const sql = `insert into finanzas.movimientos_caja (centro_id, concepto, categoria, tipo, monto, creado_por) values ($1, 'Prueba inventada', 'insumos', 'gasto', 1, $2)`
    expect(await codigo(base.comoServicio((tx) => tx.query(sql, [VER, ana])))).toBe('ok')
    expect(await codigo(base.db.query(sql, [VER, ana]))).toBe('ok')
  })
})

describe('cuentas desde el SQL Editor (supabase/APLICAR.md, sección 6)', () => {
  it('el primer administrador entra, cambia su contraseña y recibe sus roles; si es el único, se restablece igual', async () => {
    const correo = `primer.admin.${ronda}@ejemplo.test`
    const id = (await base.db.query<{ id: string }>(`insert into auth.users (email, encrypted_password) values ($1, 'hash-temporal') returning id`, [correo])).rows[0]!.id
    const datos = { CORREO_DEL_ADMIN: correo, CORREO_DE_LA_PERSONA: correo, NOMBRE_COMPLETO: 'Persona Prueba', ESCRIBE_AQUI: 'Inventada2026' }
    await base.db.exec(bloqueDeAplicar(['CORREO_DEL_ADMIN', 'exigir_cambio_de_contrasena'], datos))
    await base.db.exec(bloqueDeAplicar(['CORREO_DEL_ADMIN', `'direccion'`], datos))

    expect(await estado(id)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vencida: false })
    expect(await tengoRol(id, 'admin_app')).toBe(false)
    await cambiarContrasena(id)
    expect([await tengoRol(id, 'admin_app'), await tengoRol(id, 'direccion')]).toEqual([true, true])

    // Olvidó su contraseña y nadie más administra. PGlite no trae pgcrypto: basta con otra huella.
    await base.db.exec(`
      create or replace function extensions.gen_salt(text, integer) returns text language sql as 'select $1 || $2';
      create or replace function extensions.crypt(text, text) returns text language sql as 'select md5($1 || $2)';`)
    const restablecer = bloqueDeAplicar(['ESCRIBE_AQUI'], datos)
    await base.db.exec(restablecer)
    expect(await estado(id)).toMatchObject({ estado: 'contrasena_temporal', contrasena_vencida: false })
    expect(await codigo(marcar(id))).toBe('MU001')

    // Si la dejó vencer, otra temporal la sustituye.
    await base.db.query(`update public.contrasenas_temporales set creado_en = now() - interval '8 days' where persona_id = $1`, [id])
    expect(await codigo(marcar(id))).toBe('MU002')
    await base.db.exec(restablecer)
    await cambiarContrasena(id)
    expect((await estado(id)).estado).toBe('activa')
    expect([await tengoRol(id, 'admin_app'), await tengoRol(id, 'direccion')]).toEqual([true, true])
  })

  it('otra contraseña temporal: con un correo que no existe o una clave que no cumple se detiene y no cambia nada', async () => {
    await base.db.exec(`
      create or replace function extensions.gen_salt(text, integer) returns text language sql as 'select $1 || $2';
      create or replace function extensions.crypt(text, text) returns text language sql as 'select md5($1 || $2)';`)
    const correo = (await base.db.query<{ email: string }>('select email from auth.users where id = $1', [ana])).rows[0]!.email
    const poner = (de: string, clave: string) => base.db.exec(bloqueDeAplicar(['ESCRIBE_AQUI'], { CORREO_DE_LA_PERSONA: de, ESCRIBE_AQUI: clave }))
    const todo = async () =>
      (
        await base.db.query(
          `select (select jsonb_agg(to_jsonb(u) order by u.id) from auth.users u) as cuentas,
                  (select jsonb_agg(to_jsonb(t) order by t.persona_id) from public.contrasenas_temporales t) as temporales`,
        )
      ).rows
    const antes = await todo()
    const FALLOS = [
      ['no.existe@ejemplo.test', 'Inventada2026', 'No se cambió nada: no existe una cuenta con ese correo.'],
      [correo, 'corta1', 'No se cambió nada: la contraseña'],
      [correo, 'Con-simbolo-2026', 'No se cambió nada: la contraseña'],
      [correo, 'ESCRIBE_AQUI', 'No se cambió nada: la contraseña'],
    ] as const
    for (const [de, clave, mensaje] of FALLOS) {
      const error = await poner(de, clave).then(() => null, (e: Error) => e)
      expect(error?.message, clave).toContain(mensaje)
      expect(error?.message, clave).not.toContain(clave)
      expect(await todo(), clave).toEqual(antes)
    }

    await poner(correo.toUpperCase(), 'Inventada2026')
    expect((await base.db.query('select encrypted_password as c from auth.users where id = $1', [ana])).rows).toEqual([
      (await base.db.query(`select extensions.crypt('Inventada2026', extensions.gen_salt('bf', 10)) as c`)).rows[0],
    ])
    expect((await estado(ana)).estado).toBe('contrasena_temporal')
    await cambiarContrasena(ana)
    expect((await estado(ana)).estado).toBe('activa')
  })

  it('a una cuenta que ya existe se le agrega el rol que falta sin pausarla ni repetirlo', async () => {
    const jefa = await crear('jefa', 'direccion', null)
    const correo = (await base.db.query<{ correo: string }>('select correo from public.personas where id = $1', [jefa])).rows[0]!.correo
    const siguen = async () => (await base.db.query<{ correo: string }>(bloqueDeAplicar(['count(distinct m.rol)'], {}))).rows.map((f) => f.correo)
    expect(await siguen()).not.toContain(correo)
    for (const falta of ['admin_app', 'direccion']) {
      const agregar = bloqueDeAplicar([`select p.id, '${falta}'`], { CORREO_DE_LA_PERSONA: correo })
      await base.db.exec(agregar)
      await base.db.exec(agregar)
      expect(await siguen(), falta).toContain(correo)
      expect(await contar(jefa, `membresias where persona_id = '${jefa}'`), falta).toBe(2)
    }
  })

  it.each([
    ['temporal', 'contrasena_temporal'],
    ['desactivada', 'desactivada'],
  ])('mi_estado_de_acceso() responde con la cuenta %s', async (causa, dice) => {
    await pausar(ana, causa)
    expect((await estado(ana)).estado).toBe(dice)
  })
})

describe('una cuenta en pausa no lee ni escribe nada', () => {
  enSuPropiaBase()
  /** Dirección, MVZ y administración de red, y responsable en Veranda: activa, ve y escribe en todas las tablas. */
  let toda = ''

  beforeAll(async () => {
    toda = await crear('toda', 'direccion', null)
    await base.agregarMembresia(toda, 'mvz', null)
    await base.agregarMembresia(toda, 'admin_app', null)
    await base.agregarMembresia(toda, 'responsable_centro', 'VER')

    // Datos inventados para que ninguna tabla ni vista quede vacía.
    const capturaDe = (codigoRutina: string, datos: Record<string, unknown>) =>
      base.db.query(
        `insert into public.capturas (id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
         select gen_random_uuid(), $1, id, version, case when codigo = 'R-01' then $4::uuid end, public.hoy_mx(), $3::text::jsonb, now()
           from public.plantillas_rutina where vigente and codigo = $2`,
        [VER, codigoRutina, JSON.stringify(datos), PARVADA_VER],
      )
    await capturaDe('R-08', { producto: 'Alimento postura', tipo_movimiento: 'conteo', cantidad: 100, unidad: 'kg', cantidad_kg: 100 })
    await capturaDe('R-08', { producto: 'Producto Inventado', tipo_movimiento: 'entrada', cantidad: 1, unidad: 'kg' })
    await base.db.query(`insert into public.insumos_nombres (nombre, insumo_id) select 'Otro Nombre Inventado', id from public.insumos limit 1`)
    await capturaDe('R-01', { hembras_presentes: 400, machos_presentes: 40, mortalidad_hembras: 40, mortalidad_machos: 0, alimento_kg: 40 })
    await capturaDe('R-04', { huevos_ingresados: 100, huevos_a_nacedora: 100, nacidos_vivos: 90, porcentaje_nacimiento: 90 })
    await capturaDe('R-05', { parvada: PARVADA_VER, vacuna: 'marek', aves_vacunadas: 10 })
    await capturaDe('R-07', { parvada: PARVADA_VER, tipo: 'descarte', aves: 1 })
    await capturaDe('R-14', { vehiculo: 'Camioneta inventada', km_inicial: 10, km_final: 20 })
    await capturaDe('R-15', { destino: 'Destino inventado' })
    await capturaDe('R-16', { productor: 'Productor inventado', total_piezas: 30 })
    // Esta solicitud crea su pendiente.
    await capturaDe('R-24', { descripcion: 'Lona inventada', cantidad: 1, unidad: 'rollo' })
    await base.db.query(
      `insert into public.incidencias_cambios (id, incidencia_id, centro_id, nota, hecho_en) select gen_random_uuid(), id, centro_id, 'Nota inventada', now() from public.incidencias`,
    )
    await base.db.query(
      `insert into public.conflictos_sincronizacion (captura_id, centro_id, campo) select id, centro_id, 'alimento_kg' from public.capturas limit 1`,
    )
    await base.db.query(`insert into public.vehiculos (centro_id, nombre) values ($1, 'Camioneta inventada')`, [VER])
    await base.db.query(
      `insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, parvada_id)
       values (public.id_tarea($1, 'R-01', public.hoy_mx(), $4), $1, $2, $3, public.hoy_mx(), $4)`,
      [VER, plantilla.id, plantilla.version, PARVADA_VER],
    )
    // Y una de hace dos días que se capturó hoy.
    await base.db.query(
      `with tarea as (
         insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, parvada_id)
         values (public.id_tarea($1, 'R-01', public.hoy_mx() - 2, $4), $1, $2, $3, public.hoy_mx() - 2, $4)
         returning id, fecha
       )
       insert into public.capturas (id, tarea_id, centro_id, plantilla_id, plantilla_version, parvada_id, fecha, datos, capturado_en)
       select gen_random_uuid(), id, $1, $2, $3, $4, fecha, '{}'::jsonb, now() from tarea`,
      [VER, plantilla.id, plantilla.version, PARVADA_VER],
    )
    // Otro celular la capturó un minuto antes: también es tardía.
    await base.db.query(
      `insert into public.capturas_hora_temprana (captura_id, capturado_en)
       select id, capturado_inicial_en - interval '1 minute' from public.capturas where fecha = public.hoy_mx() - 2 and plantilla_id = $1`,
      [plantilla.id],
    )
    // Lo propio: también se reconoce por persona, no solo por rol.
    await consultar(toda, `insert into public.dispositivos (persona_id, nombre) values ($1, 'Celular inventado')`, [toda])
    await consultar(toda, 'select public.marcar_avisos_vistos(now())')
    await consultar(
      toda,
      `insert into public.alertas_atencion (clave, centro_id, indicador, estado, accion)
       values ('mortalidad_diaria:' || $1::text || ':2026-12-01', $1::uuid, 'mortalidad_diaria', 'atendida', 'Acción inventada')`,
      [VER],
    )
    await caja(toda)
    await foto(toda)
  })

  /** Tablas y vistas (para escribir, las que se pueden) de public y finanzas sobre las que la sesión tiene ese permiso en alguna columna. */
  const relaciones = async (permiso: string) =>
    (
      await base.db.query<{ r: string }>(
        `select format('%I.%I', n.nspname, c.relname) as r from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname in ('public', 'finanzas') and c.relkind in ('r', 'p', 'v', 'm', 'f')
            and ($1 = 'select' or pg_relation_is_updatable(c.oid, false) <> 0)
            and case when $1 = 'delete' then has_table_privilege('authenticated', c.oid, $1) else has_any_column_privilege('authenticated', c.oid, $1) end
          order by 1`,
        [permiso],
      )
    ).rows.map((f) => f.r)
  /** Cuántas filas ve en cada una, en una sola consulta. */
  const leidas = async (yo: string, tablas: string[]) =>
    Object.fromEntries(
      (await consultar<{ r: string; n: number }>(yo, tablas.map((t) => `select '${t}' as r, count(*)::int as n from ${t}`).join(' union all '))).map((f) => [f.r, f.n]),
    )
  const CAUSAS = ['temporal', 'desactivada']

  it('de todas las tablas y vistas solo lee su propia fila de personas', async () => {
    const tablas = [...(await relaciones('select')), 'storage.objects']
    expect(tablas.length).toBeGreaterThan(35)
    await poner(toda, 'activa')
    const activa = await leidas(toda, tablas)
    // Si falla con una tabla o vista nueva: agrega arriba un dato que esta cuenta vea.
    expect(tablas.filter((t) => !activa[t])).toEqual([])

    for (const causa of CAUSAS) {
      await poner(toda, causa)
      expect(await leidas(toda, tablas), causa).toEqual({ ...Object.fromEntries(tablas.map((t) => [t, 0])), 'public.personas': 1 })
      expect(await consultar(toda, 'select id from public.personas'), causa).toEqual([{ id: toda }])
    }
  })

  it('no cambia ni borra ninguna fila directo en las tablas', async () => {
    const cambios: Record<string, string> = {}
    for (const t of await relaciones('update')) {
      const { rows } = await base.db.query<{ c: string }>(
        `select quote_ident(attname) as c from pg_attribute
          where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = '' and has_column_privilege('authenticated', attrelid, attnum, 'update')
          order by attnum desc limit 1`,
        [t],
      )
      cambios[`update ${t}`] = `update ${t} set ${rows[0]!.c} = ${rows[0]!.c}`
    }
    for (const t of await relaciones('delete')) cambios[`delete ${t}`] = `delete from ${t}`
    expect(Object.keys(cambios).length).toBeGreaterThan(18)
    /** Filas que cambiaría; nada se queda guardado. */
    const afectadas = async () => {
      const cuantas: Record<string, number> = {}
      for (const [nombre, sql] of Object.entries(cambios)) {
        await base.comoUsuario(toda, async (tx) => {
          cuantas[nombre] = (await tx.query(sql)).affectedRows ?? 0
          await tx.rollback()
        })
      }
      return cuantas
    }
    await poner(toda, 'activa')
    expect(Object.entries(await afectadas()).filter(([, n]) => n === 0)).toEqual([])
    for (const causa of CAUSAS) {
      await poner(toda, causa)
      expect(Object.entries(await afectadas()).filter(([, n]) => n > 0), causa).toEqual([])
    }
  })

  it('no agrega ninguna fila directo en las tablas', async () => {
    // Se intenta repetir una fila que ya existe. Los permisos se revisan antes que la llave: 23505 quiere
    // decir que sí tenía permiso.
    const cual: Record<string, string> = {
      'public.membresias': `where persona_id <> '${toda}' and rol = 'campo'`,
      'public.dispositivos': `where persona_id = '${toda}'`,
      'public.alertas_atencion': `where atendida_por = '${toda}'`,
      'public.tareas_rutina': `where centro_id = '${VER}'`,
    }
    const tablas = await relaciones('insert')
    expect(tablas.length).toBeGreaterThan(15)
    const filas: Record<string, string> = {}
    for (const t of tablas) filas[t] = (await base.db.query<{ f: string }>(`select to_jsonb(x)::text as f from ${t} x ${cual[t] ?? ''} limit 1`)).rows[0]!.f
    // Una columna generada no se puede escribir: se deja fuera.
    const columnas: Record<string, string> = {}
    for (const t of tablas)
      columnas[t] = (
        await base.db.query<{ c: string }>(
          `select string_agg(quote_ident(attname), ', ' order by attnum) as c from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped and attgenerated = ''`,
          [t],
        )
      ).rows[0]!.c
    const respuestas = async () => {
      const r: Record<string, string> = {}
      for (const t of tablas)
        r[t] = await codigo(consultar(toda, `insert into ${t} (${columnas[t]}) select ${columnas[t]} from jsonb_populate_record(null::${t}, $1::text::jsonb)`, [filas[t]]))
      return r
    }
    // En estas, un disparador responde antes que la política: caja chica y pendientes se reintentan, y la
    // tarea no encuentra su rutina, que en pausa tampoco se ve.
    const antes = {
      'finanzas.movimientos_caja': 'PT401',
      'public.incidencias': 'PT401',
      'public.incidencias_cambios': 'PT401',
      'public.tareas_rutina': '23503',
    }
    await poner(toda, 'activa')
    expect(await respuestas()).toEqual(Object.fromEntries(tablas.map((t) => [t, '23505'])))
    for (const causa of CAUSAS) {
      await poner(toda, causa)
      expect(await respuestas(), causa).toEqual({ ...Object.fromEntries(tablas.map((t) => [t, '42501'])), ...antes })
    }
  })
})

describe('regresar_0013.sql y volver_a_0013.sql', () => {
  enSuPropiaBase()
  const REGRESAR = 'supabase/emergencia/regresar_0013.sql'
  const VOLVER = 'supabase/emergencia/volver_a_0013.sql'
  const DE_ROLES = ['mi_persona_id()', 'tengo_rol(rol_app[])', 'tengo_rol_de_red(rol_app[])', 'puedo_ver_centro(uuid)', 'tengo_rol_en_centro(uuid,rol_app[])', 'pertenezco_a_organizacion(uuid)']

  /** Texto y permisos de cada función de public y finanzas. */
  const funciones = async () =>
    Object.fromEntries(
      (
        await base.db.query<{ f: string; def: string; permisos: string }>(
          `select p.oid::regprocedure::text as f, pg_get_functiondef(p.oid) as def, p.proacl::text as permisos
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'finanzas')`,
        )
      ).rows.map(({ f, def, permisos }) => [f, { def, permisos }]),
    )

  it('0013 → regresar → volver, cada uno dos veces: solo cambian las funciones de la pausa y todo vuelve a quedar igual', async () => {
    const org = await darLosOtrosRoles(ana)
    const originales = await funciones()
    // Sin la pausa, las de roles son las mismas menos las dos condiciones de la contraseña temporal.
    const sinPausa = Object.fromEntries(
      DE_ROLES.map((f) => {
        const { def, permisos } = originales[f]!
        const quedan = def.split('\n').filter((l) => !l.includes('and not exists (select 1 from'))
        expect(def.split('\n').length - quedan.length, f).toBe(2)
        return [f, { def: quedan.join('\n'), permisos }]
      }),
    )
    // mi_persona_id() termina justo en esas condiciones: el punto y coma queda en otra línea.
    const deRoles = (todas: Awaited<ReturnType<typeof funciones>>) =>
      Object.fromEntries(DE_ROLES.map((f) => [f, { ...todas[f]!, def: todas[f]!.def.replace('p.activa;\n', 'p.activa\n') }]))
    const revisar = async (vez: string, conPausa: boolean) => {
      const { rows } = await base.db.query<{ revision: string; listo: boolean }>(bloqueDeAplicar([`'pausa activa'`], {}))
      expect(rows.map((f) => f.listo), vez).toEqual([true, true, true, true, conPausa])
      for (const causa of ['activa', 'temporal', 'desactivada']) {
        await poner(ana, causa)
        const puede = causa === 'activa' || (causa === 'temporal' && !conPausa)
        expect([...(await lasSeis(ana, org)), await habilitada(ana)], `${vez}, ${causa}`).toEqual(Array(7).fill(puede))
        expect(await enviarLasTres(ana, ana), `${vez}, ${causa}`).toEqual(puede ? LAS_TRES_OK : LAS_TRES_EN_PAUSA)
        expect(await enviarLasTres(ana, beto), `${vez}, ${causa}`).toEqual(LAS_TRES_EN_PAUSA)
      }
    }

    await revisar('0013', true)
    for (const vez of ['regresar 1', 'regresar 2']) {
      await aplicarArchivo(REGRESAR)
      const ahora = await funciones()
      expect(deRoles(ahora), vez).toEqual(sinPausa)
      expect(ahora['cuenta_habilitada()']!.permisos).toBe(originales['cuenta_habilitada()']!.permisos)
      // Las demás no cambian.
      expect({ ...ahora, ...Object.fromEntries([...DE_ROLES, 'cuenta_habilitada()'].map((f) => [f, originales[f]])) }, vez).toEqual(originales)
      await revisar(vez, false)
    }
    for (const vez of ['volver 1', 'volver 2']) {
      await aplicarArchivo(VOLVER)
      expect(await funciones(), vez).toEqual(originales)
      await revisar(vez, true)
    }
  })

  it('después de regresar, la contraseña temporal se cambia igual', async () => {
    await temporal(ana)
    await aplicarArchivo(REGRESAR)
    expect((await estado(ana)).estado).toBe('contrasena_temporal')
    await cambiarContrasena(ana)
    expect((await estado(ana)).estado).toBe('activa')
    await foto(ana)
    await pausar(ana, 'desactivada')
    expect(await fotosPropias(ana)).toBe(0)
    await aplicarArchivo(VOLVER)
  })

  it.each([REGRESAR, VOLVER])('%s se detiene sin cambiar nada si falta 0013', async (archivo) => {
    const antes = await funciones()
    await base.db.exec('alter function public.exigir_envio(uuid, text) rename to exigir_envio_oculta')
    try {
      await expect(aplicarArchivo(archivo)).rejects.toThrow('Falta aplicar 0013_envios_en_pausa.sql. No se cambió nada.')
      await base.db.exec('rollback')
    } finally {
      await base.db.exec('alter function public.exigir_envio_oculta(uuid, text) rename to exigir_envio')
    }
    expect(await funciones()).toEqual(antes)
  })
})
