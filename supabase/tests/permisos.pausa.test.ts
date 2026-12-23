// @vitest-environment node
/**
 * Cuenta en pausa (0013): con contraseña temporal pendiente o desactivada no se reconoce ningún rol, y
 * los envíos (captura, caja chica y foto) responden un error que la app reintenta.
 *
 * Una sola base para el archivo, salvo el regreso de emergencia, que cambia funciones y usa la suya.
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
/** cuenta_habilitada() no se da a nadie: se llama con los datos de la sesión, pero sin cambiar de rol. */
const habilitada = (yo: string) =>
  base.db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' })])
    return (await tx.query<{ r: boolean }>('select public.cuenta_habilitada() as r')).rows[0]!.r
  })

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

  it('exigir_cambio_de_contrasena() toma el mismo turno que guardar_membresias(), antes de escribir', async () => {
    const jefa = await crear('jefa', 'direccion', null)
    await base.agregarMembresia(jefa, 'admin_app', null)
    const TURNOS = `select classid::text, objid::text, objsubid from pg_locks where locktype = 'advisory' order by 1, 2`
    const deAna = JSON.stringify([{ rol: 'campo', centro_id: VER }])
    const esperado = await base.comoUsuario(jefa, async (tx) => {
      await tx.query('select public.guardar_membresias($1, $2::text::jsonb, $2::text::jsonb)', [ana, deAna])
      return (await tx.query(TURNOS)).rows
    })
    expect(esperado).toHaveLength(1)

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
  })
})

describe('las funciones de roles y cuenta_habilitada()', () => {
  it('siempre dicen lo mismo', async () => {
    const org = (await base.db.query<{ id: string }>('select id from public.organizaciones limit 1')).rows[0]!.id
    await base.agregarMembresia(ana, 'mvz', null)
    await base.agregarMembresia(ana, 'cliente_usuario', null, { organizacionId: org })
    const lasSeis = async () =>
      Object.values(
        (
          await consultar<Record<string, boolean>>(
            ana,
            `select public.mi_persona_id() is not null as a, public.tengo_rol(array['campo']::public.rol_app[]) as b,
                    public.tengo_rol_de_red(array['mvz']::public.rol_app[]) as c, public.puedo_ver_centro($1) as d,
                    public.tengo_rol_en_centro($1, array['campo']::public.rol_app[]) as e, public.pertenezco_a_organizacion($2) as f`,
            [VER, org],
          )
        )[0]!,
      )
    for (const causa of ['activa', 'temporal', 'marca sin huella', 'huella sin marca', 'desactivada', 'activa']) {
      await poner(ana, causa)
      const puede = await habilitada(ana)
      expect(puede, causa).toBe(causa === 'activa')
      expect(await lasSeis(), causa).toEqual(Array(6).fill(puede))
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
                            'cuenta_habilitada', 'exigir_envio', 'enviar_captura', 'enviar_captura_interna', 'revisar_autor_de_caja',
                            'marcar_contrasena_cambiada', 'exigir_cambio_de_contrasena')
        order by p.proname`,
    )
    const fila = (f: string, volatil: string, sesion: boolean) => ({ f, corre: `${volatil} definer search_path=""`, sesion, visitante: false })
    expect(rows).toEqual([
      fila('cuenta_habilitada()', 's', false),
      fila('enviar_captura(jsonb)', 'v', true),
      fila('enviar_captura_interna(jsonb)', 'v', false),
      fila('exigir_cambio_de_contrasena(uuid)', 'v', false),
      fila('exigir_envio(uuid,text)', 's', true),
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
      create function extensions.gen_salt(text, integer) returns text language sql as 'select $1 || $2';
      create function extensions.crypt(text, text) returns text language sql as 'select md5($1 || $2)';`)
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

  it.each([
    ['temporal', 'contrasena_temporal'],
    ['desactivada', 'desactivada'],
  ])('mi_estado_de_acceso() responde con la cuenta %s', async (causa, dice) => {
    await pausar(ana, causa)
    expect((await estado(ana)).estado).toBe(dice)
  })
})

describe('regresar_0013.sql', () => {
  let anterior: BaseDePrueba
  beforeAll(async () => {
    anterior = base
    base = await abrir()
  })
  afterAll(async () => {
    await base.cerrar()
    base = anterior
  })

  it('quita la pausa por contraseña temporal, conserva la de cuentas desactivadas y se puede aplicar dos veces', async () => {
    const conservadas = async () =>
      (
        await base.db.query(
          `select pg_get_functiondef(p.oid) as def, p.proacl::text from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname in ('exigir_cambio_de_contrasena', 'marcar_contrasena_cambiada', 'exigir_envio')
            order by p.proname`,
        )
      ).rows
    const antes = await conservadas()
    expect(antes).toHaveLength(3)
    await temporal(ana)
    expect(await enviarLasTres(ana, ana)).toEqual(LAS_TRES_EN_PAUSA)

    for (const vez of [1, 2]) {
      await aplicarArchivo('supabase/emergencia/regresar_0013.sql')
      expect(await enviarLasTres(ana, ana), `vez ${vez}`).toEqual(LAS_TRES_OK)
      expect(await enviarLasTres(ana, beto), `vez ${vez}`).toEqual(LAS_TRES_EN_PAUSA)
      expect(await contar(ana, 'membresias')).toBeGreaterThan(0)
      expect(await conservadas()).toEqual(antes)
    }

    // La app sigue pidiendo cambiarla, y cambiarla funciona.
    expect((await estado(ana)).estado).toBe('contrasena_temporal')
    await cambiarContrasena(ana)
    expect((await estado(ana)).estado).toBe('activa')

    await pausar(ana, 'desactivada')
    expect(await enviarLasTres(ana, ana)).toEqual(LAS_TRES_EN_PAUSA)
    expect([await tengoRol(ana, 'campo'), await habilitada(ana), await fotosPropias(ana)]).toEqual([false, false, 0])
  })
})
