// @vitest-environment node
/**
 * Portal de clientes (0036, RF-POR-01 y RF-POR-02): un cliente solo lee de las tablas lo de su propia cuenta,
 * cada función portal_* contesta solo lo de su organización, y quién abre el portal, publica el aviso y da
 * cuentas de cliente. Los casos de cada función están en portal/casos.*.ts. Todo inventado.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MARCA_INTERNA, sembrarTodasLasTablas } from './datosDeTodas'
import { crearBaseDePrueba, listarMigraciones, type BaseDePrueba, type RolApp } from './harness'
import type { CasosPortal, EscenaPortal, Llamada } from './portal/escena'

const MURLOTA = '00000000-0000-4000-8000-000000000001'
const AVISO = 'Aviso de privacidad inventado para pruebas. '.repeat(6)
const SALIDAS = Object.values(import.meta.glob<CasosPortal>('./portal/casos.*.ts', { eager: true, import: 'default' }))
const CASOS = SALIDAS.flatMap((s) => s.casos)
/** Corren antes de tener acceso: tienen sus propias pruebas abajo. */
const ANTES_DE_ENTRAR = ['portal_aceptar_aviso', 'portal_inicio']

let base: BaseDePrueba
let e: EscenaPortal
let VER = ''

const codigo = (accion: Promise<unknown>): Promise<string> =>
  accion.then(() => 'ok', (error: { code?: string }) => error.code ?? String(error))
const consultar = async <T>(yo: string, sql: string, params: unknown[] = []): Promise<T[]> => (await base.comoUsuario(yo, (tx) => tx.query<T>(sql, params))).rows

/** Cambia algo sin sesión, consulta con la de `yo` y deshace todo. */
async function ensayo<T = Record<string, unknown>>(cambio: string, yo: string, { sql, params = [] }: Llamada): Promise<T[]> {
  let filas: T[] = []
  await base.db.transaction(async (tx) => {
    if (cambio) await tx.exec(cambio)
    await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ sub: yo, role: 'authenticated' }), yo])
    await tx.exec('set local role authenticated')
    filas = (await tx.query<T>(sql, params)).rows
    await tx.rollback()
  })
  return filas
}
const SIN_AVISO = 'delete from public.aceptaciones_aviso where true; delete from public.avisos_privacidad where true;'

/** Cada una basta para no poder entrar. */
const NO_ENTRA: Record<string, (yo: string, org: string) => string> = {
  'portal cerrado': () => 'update public.portal_config set abierto = false where id',
  'organización cerrada': (_yo, org) => `update public.clientes_portal set abierto = false where organizacion_id = '${org}'`,
  'versión del aviso sin aceptar': () => `insert into public.avisos_privacidad (texto) values ('${AVISO}')`,
  'cuenta desactivada': (yo) => `update public.personas set activa = false where id = '${yo}'`,
  'contraseña temporal': (yo) => `select public.exigir_cambio_de_contrasena('${yo}')`,
  'también con un rol interno': (yo) => `insert into public.membresias (persona_id, centro_id, rol) values ('${yo}', '${VER}', 'campo')`,
  'membresía terminada': (yo) => `update public.membresias set desde = public.hoy_mx() - 2, hasta = public.hoy_mx() - 1 where persona_id = '${yo}'`,
  'organización dada de baja': (_yo, org) => `update public.organizaciones set activa = false where id = '${org}'`,
  'organización de Murlota': (_yo, org) => `update public.organizaciones set tipo = 'murlota' where id = '${org}'`,
}

beforeAll(async () => {
  base = await crearBaseDePrueba({ demo: true })
  VER = await base.idCentro('VER')
  const organizacion = async (nombre: string, tipo: string) =>
    (await base.db.query<{ id: string }>('insert into public.organizaciones (nombre, tipo, rfc, contacto_principal) values ($1, $2, $3, $3) returning id', [nombre, tipo, MARCA_INTERNA])).rows[0]!.id
  const org = await organizacion('Granja Inventada', 'productor')
  const ajena = await organizacion(`Otra Granja ${MARCA_INTERNA}`, 'productor')
  const orgSocio = await organizacion('Socio Inventado', 'socio_ciidenna')
  const persona = (nombre: string, rol: RolApp, organizacionId: string) => base.crearUsuarioDePrueba(`${nombre}@ejemplo.test`, rol, null, { organizacionId })

  const toda = await base.crearUsuarioDePrueba('toda@ejemplo.test', 'direccion', null, { nombre: `Persona ${MARCA_INTERNA}` })
  await base.agregarMembresia(toda, 'mvz', null)
  await base.agregarMembresia(toda, 'admin_app', null)
  await base.agregarMembresia(toda, 'responsable_centro', 'VER')
  await sembrarTodasLasTablas(base, toda)
  await base.db.query('update public.centros set socio_id = $1, responsable_id = $2 where id = $3', [orgSocio, toda, VER])

  // Fue de campo en Veranda y dejó algo suyo en cada parte.
  const exCampo = await base.crearUsuarioDePrueba('ex.campo@ejemplo.test', 'campo', 'VER', { desde: '2026-01-01' })
  await dejarAlgoSuyo(exCampo)
  await terminarRoles(exCampo)
  await base.agregarMembresia(exCampo, 'cliente_usuario', null, { organizacionId: org })

  e = {
    base, org, ajena, orgSocio, toda, exCampo,
    cliente: await persona('cliente', 'cliente_admin', org),
    usuario: await persona('usuario', 'cliente_usuario', org),
    socio: await persona('socio', 'cliente_admin', orgSocio),
    clienteAjeno: await persona('cliente.ajeno', 'cliente_admin', ajena),
  }

  // Se abre como lo hace la app: Dirección publica, abre, y cada quien acepta.
  const version = (await consultar<{ v: number }>(toda, 'select public.publicar_aviso_privacidad($1) as v', [AVISO]))[0]!.v
  await consultar(toda, 'select public.cambiar_portal(true)')
  for (const id of [org, ajena]) await consultar(toda, 'select public.abrir_cliente($1, true, null)', [id])
  await consultar(toda, `select public.abrir_cliente($1, true, array['aves', 'postura', 'incubacion', 'sanidad', 'bitacoras'])`, [orgSocio])
  for (const yo of [e.cliente, e.usuario, exCampo, e.socio, e.clienteAjeno]) await consultar(yo, 'select public.portal_aceptar_aviso($1)', [version])

  for (const salida of SALIDAS) await salida.sembrar?.(e)
}, 120_000)
afterAll(() => base?.cerrar())

const caja = (yo: string) =>
  consultar(yo, `insert into finanzas.movimientos_caja (centro_id, concepto, categoria, tipo, monto) values ($1, 'Prueba inventada', 'insumos', 'gasto', 1)`, [VER])
async function dejarAlgoSuyo(yo: string): Promise<void> {
  await caja(yo)
  await consultar(yo, `insert into storage.objects (bucket_id, name) values ('evidencias', $1)`, [`${VER}/2026-12/${yo}.jpg`])
  await consultar(yo, `insert into public.dispositivos (persona_id, nombre) values ($1, 'Celular inventado')`, [yo])
  await consultar(yo, 'select public.marcar_avisos_vistos(now(), $1)', [VER])
  await consultar(yo, `insert into public.incidencias (id, centro_id, texto) values (gen_random_uuid(), $1, 'Bisagra floja (inventado)')`, [VER])
}
const terminarRoles = (yo: string) => base.db.query('update public.membresias set hasta = public.hoy_mx() - 1 where persona_id = $1', [yo])
const loPropio = async (yo: string) =>
  (await consultar<{ caja: number; fotos: number }>(yo, `select (select count(*)::int from finanzas.movimientos_caja) as caja, (select count(*)::int from storage.objects) as fotos`))[0]

describe('un cliente no lee tablas', () => {
  it('de todas las tablas y vistas solo obtiene lo que es de su propia cuenta', async () => {
    // Todas, también las que no dejan leer a nadie con sesión.
    const { rows } = await base.db.query<{ r: string; lee: boolean }>(
      `select format('%I.%I', n.nspname, c.relname) as r, has_any_column_privilege('authenticated', c.oid, 'select') as lee
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('public', 'finanzas') and c.relkind in ('r', 'p', 'v', 'm', 'f') order by 1`,
    )
    const tablas = [...rows.map((f) => f.r), 'storage.objects']
    expect(tablas.length).toBeGreaterThan(40)

    const vacias: string[] = []
    // Una vista que revisa el rol sale vacía sin sesión: esa se lee con la de quien tiene todos los roles.
    const conAlgo = async (sql: string) => (await base.db.query(sql)).rows.length > 0 || (await consultar(e.toda, sql)).length > 0
    for (const { r, lee } of rows) if (lee && !(await conAlgo(`select 1 from ${r} limit 1`))) vacias.push(r)
    // Si falla con una tabla o vista nueva: agrega un dato en datosDeTodas.ts.
    expect(vacias).toEqual([])

    const DUENO: Record<string, string> = {
      'public.personas': 'id',
      'public.membresias': 'persona_id',
      'public.dispositivos': 'persona_id',
      'public.avisos_vistos': 'persona_id',
    }
    const leidas = async (yo: string) => {
      const cuantas: Record<string, number> = {}
      for (const t of tablas) {
        const filas = await consultar<{ d: string | null }>(yo, `select ${DUENO[t] ?? 'null'}::text as d from ${t}`).catch((error: { code?: string }) => {
          if (error.code === '42501') return []
          throw error
        })
        if (filas.length === 0) continue
        cuantas[t] = filas.length
        if (DUENO[t]) expect(new Set(filas.map((f) => f.d)), t).toEqual(new Set([yo]))
      }
      return cuantas
    }
    for (const yo of [e.cliente, e.usuario, e.socio]) expect(await leidas(yo)).toEqual({ 'public.personas': 1, 'public.membresias': 1 })
    expect(await leidas(e.exCampo)).toEqual({ 'public.personas': 1, 'public.membresias': 2, 'public.dispositivos': 1, 'public.avisos_vistos': 1 })
  })

  it('el equipo de un centro no ve a los clientes, sus organizaciones ni sus llaves', async () => {
    const campo = await base.crearUsuarioDePrueba('campo.ver@ejemplo.test', 'campo', 'VER')
    expect(await consultar(campo, 'select id from public.personas where id = any ($1)', [[e.cliente, e.usuario, e.socio]])).toEqual([])
    expect(await consultar(campo, 'select id from public.organizaciones where tipo <> $1', ['murlota'])).toEqual([])
    expect(await consultar(campo, 'select 1 from public.clientes_portal')).toEqual([])
  })

  it('la caja chica y las fotos propias son para quien sigue en el equipo', async () => {
    const yo = await base.crearUsuarioDePrueba('sigue@ejemplo.test', 'campo', 'VER', { desde: '2026-01-01' })
    await dejarAlgoSuyo(yo)
    expect(await loPropio(yo)).toEqual({ caja: 1, fotos: 1 })
    await terminarRoles(yo)
    expect(await loPropio(yo)).toEqual({ caja: 0, fotos: 0 })
    await base.agregarMembresia(yo, 'cliente_usuario', null, { organizacionId: e.org })
    expect(await loPropio(yo)).toEqual({ caja: 0, fotos: 0 })
  })
})

describe('funciones portal_*', () => {
  it('cada una tiene su caso, corre con permisos propios y pasa por la puerta', async () => {
    const { rows } = await base.db.query<{ f: string; propia: boolean; ruta: string[] | null; puerta: boolean; anon: boolean }>(
      `select proname as f, prosecdef as propia, proconfig as ruta, prosrc ~ 'public\\.(exigir_cliente|es_cliente_de)\\(' as puerta,
              has_function_privilege('anon', oid, 'execute') as anon
         from pg_proc where pronamespace = 'public'::regnamespace and proname like 'portal\\_%' order by 1`,
    )
    expect(rows.map((f) => f.f)).toEqual([...ANTES_DE_ENTRAR, ...CASOS.map((c) => c.funcion)].sort())
    for (const { f, ...como } of rows) expect(como, f).toEqual({ propia: true, ruta: ['search_path=""'], puerta: !ANTES_DE_ENTRAR.includes(f), anon: false })
  })

  it('contestan lo propio sin nada interno ni de otra organización', async () => {
    const casos = [
      { quien: 'cliente' as const, funcion: 'portal_inicio', propia: (): Llamada => ({ sql: 'select public.portal_inicio() as r' }) },
      ...CASOS,
    ]
    for (const c of casos) {
      const filas = await ensayo('', e[c.quien ?? 'cliente'], c.propia(e))
      expect(filas, c.funcion).not.toEqual([])
      expect(JSON.stringify(filas), c.funcion).not.toContain(MARCA_INTERNA)
    }
  })

  it('rechazan otra organización y a quien no puede entrar', async () => {
    for (const c of CASOS) {
      const yo = e[c.quien ?? 'cliente']
      const org = c.quien === 'socio' ? e.orgSocio : e.org
      const rechazada = async (cambio: string, llamada: Llamada, donde: string) => {
        const respuesta = await ensayo(cambio, yo, llamada).then(
          (filas) => JSON.stringify(filas.map((f) => Object.values(f))),
          (error: { code?: string }) => error.code ?? String(error),
        )
        expect(respuesta, `${c.funcion}: ${donde}`).toBe(c.rechaza === 'false' ? '[[false]]' : '42501')
      }
      await rechazada('', c.ajena(e), 'otra organización')
      for (const [donde, cambio] of Object.entries(NO_ENTRA)) await rechazada(cambio(yo, org), c.propia(e), donde)
    }
  })
})

describe('la puerta', () => {
  const entra = async (cambio: string, yo: string, org: string) =>
    (await ensayo<{ r: boolean }>(cambio, yo, { sql: 'select public.es_cliente_de($1) as r', params: [org] }))[0]!.r
  interface Inicio { estado: string; organizaciones: { id: string }[]; suyas: string[] | null; aviso: { version: number; texto: string } | null; contacto: unknown }
  const inicio = async (cambio: string, yo: string) =>
    (await ensayo<{ r: Inicio }>(cambio, yo, { sql: 'select public.portal_inicio() as r' }))[0]!.r

  it('abre para su organización y para ninguna otra', async () => {
    for (const yo of [e.cliente, e.usuario, e.exCampo]) {
      expect([await entra('', yo, e.org), await entra('', yo, e.ajena), await entra('', yo, e.orgSocio), await entra('', yo, MURLOTA)]).toEqual([true, false, false, false])
    }
    expect(await entra('', e.toda, e.org)).toBe(false)
    expect(await inicio('', e.cliente)).toEqual({
      estado: 'abierto',
      organizaciones: [{ id: e.org, nombre: 'Granja Inventada', tipo: 'productor', rol: 'cliente_admin' }],
      suyas: [e.org],
      aviso: { version: expect.any(Number), texto: AVISO },
      contacto: null,
    })
  })

  it.each(Object.keys(NO_ENTRA))('no abre: %s', async (causa) => {
    const cambio = NO_ENTRA[causa]!(e.cliente, e.org)
    const vigente = (await inicio('', e.cliente)).aviso!.version
    expect(await entra(cambio, e.cliente, e.org)).toBe(false)
    const visto = await inicio(cambio, e.cliente)
    if (causa === 'versión del aviso sin aceptar') expect(visto).toMatchObject({ estado: 'aviso', organizaciones: [{ id: e.org }], aviso: { texto: AVISO } })
    else {
      // Cerrada sigue siendo suya; en pausa no se sabe; lo demás ya no lo es (0051).
      const suyas = causa === 'portal cerrado' || causa === 'organización cerrada' ? [e.org] : causa === 'cuenta desactivada' || causa === 'contraseña temporal' ? null : []
      expect(visto).toEqual({ estado: 'cerrado', organizaciones: [], suyas, aviso: null, contacto: null })
      expect(await codigo(ensayo(cambio, e.cliente, { sql: 'select public.portal_aceptar_aviso($1)', params: [vigente] }))).toBe('42501')
    }
  })

  it('solo se acepta la última versión del aviso, y repetirla no cambia nada', async () => {
    const nueva = await inicio(NO_ENTRA['versión del aviso sin aceptar']!('', ''), e.cliente)
    const vigente = (await inicio('', e.cliente)).aviso!.version
    expect(nueva.aviso!.version).toBeGreaterThan(vigente)
    expect(await codigo(consultar(e.cliente, 'select public.portal_aceptar_aviso($1)', [vigente]))).toBe('ok')
    for (const otra of [vigente - 1, vigente + 1, null]) expect(await codigo(consultar(e.cliente, 'select public.portal_aceptar_aviso($1)', [otra])), String(otra)).toBe('42501')
    expect((await base.db.query('select 1 from public.aceptaciones_aviso where persona_id = $1', [e.cliente])).rows).toHaveLength(1)
  })

  it('las funciones internas no se dan a nadie', async () => {
    expect(await codigo(consultar(e.cliente, 'select public.exigir_cliente($1)', [e.org]))).toBe('42501')
    expect(await codigo(consultar(e.cliente, 'select public.membresia_cliente($1)', [e.org]))).toBe('42501')
    expect(await codigo(base.comoAnon((tx) => tx.query('select public.portal_inicio()')))).toBe('42501')
  })

  it('soy_cuenta_de_cliente() contesta también en pausa y con la cuenta desactivada', async () => {
    const soy = async (cambio: string, yo: string) => (await ensayo<{ r: boolean }>(cambio, yo, { sql: 'select public.soy_cuenta_de_cliente() as r' }))[0]!.r
    for (const causa of ['cuenta desactivada', 'contraseña temporal']) expect(await soy(NO_ENTRA[causa]!(e.cliente, e.org), e.cliente), causa).toBe(true)
    expect(await soy('', e.exCampo)).toBe(true)
    expect(await soy(NO_ENTRA['también con un rol interno']!(e.cliente, e.org), e.cliente)).toBe(false)
    expect(await soy('', e.toda)).toBe(false)
  })
})

describe('quién abre y quién da cuentas', () => {
  const u: Partial<Record<RolApp, string>> = {}
  beforeAll(async () => {
    for (const rol of ['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app'] as const) u[rol] = await base.crearUsuarioDePrueba(`${rol}@ejemplo.test`, rol, null)
    u.responsable_centro = await base.crearUsuarioDePrueba('responsable@ejemplo.test', 'responsable_centro', 'VER')
    u.cliente_admin = e.cliente
  })
  const abrir = (abierto: boolean): Llamada => ({ sql: 'select public.abrir_cliente($1, $2, null)', params: [e.org, abierto] })

  it('Dirección publica, abre y cierra; las vacunas, solo el MVZ. Nadie escribe directo en las tablas', async () => {
    const deDireccion: Llamada[] = [
      { sql: 'select public.publicar_aviso_privacidad($1)', params: [AVISO] },
      { sql: 'select public.cambiar_portal(true)' },
      { sql: 'select public.cambiar_portal(false)' },
      abrir(true),
      abrir(false),
    ]
    for (const [rol, yo] of Object.entries(u)) {
      for (const l of deDireccion) expect(await codigo(ensayo('', yo, l)), `${rol}: ${l.sql}`).toBe(rol === 'direccion' ? 'ok' : '42501')
      expect(await codigo(ensayo('', yo, { sql: 'select public.aprobar_vacunas_portal(true)' })), rol).toBe(rol === 'mvz' ? 'ok' : '42501')
      for (const sql of [
        'update public.portal_config set abierto = true where id',
        'update public.clientes_portal set abierto = true where true',
        `insert into public.avisos_privacidad (texto) values ('${AVISO}')`,
        `insert into public.aceptaciones_aviso (persona_id, version) values ('${yo}', 1)`,
      ]) expect(await codigo(ensayo('', yo, { sql })), `${rol}: ${sql}`).toBe('42501')
    }
    // Una dirección de un solo centro tampoco.
    const deCentro = await base.crearUsuarioDePrueba('direccion.ver@ejemplo.test', 'direccion', 'VER')
    for (const l of deDireccion) expect(await codigo(ensayo('', deCentro, l)), l.sql).toBe('42501')
  })

  it('sin aviso publicado no se abre nada, pero sí se cierra; un aviso corto no se publica', async () => {
    const yo = u.direccion!
    expect(await codigo(ensayo(SIN_AVISO, yo, { sql: 'select public.cambiar_portal(true)' }))).toBe('22023')
    expect(await codigo(ensayo(SIN_AVISO, yo, abrir(true)))).toBe('22023')
    expect(await codigo(ensayo(SIN_AVISO, yo, { sql: 'select public.cambiar_portal(false)' }))).toBe('ok')
    expect(await codigo(ensayo(SIN_AVISO, yo, abrir(false)))).toBe('ok')
    expect(await codigo(ensayo('', yo, { sql: 'select public.publicar_aviso_privacidad($1)', params: [`Corto${' \n'.repeat(200)}`] }))).toBe('23514')
  })

  it('abrir un cliente: solo organizaciones de cliente activas, y los bloques se conservan si no vienen', async () => {
    const yo = u.direccion!
    const cliente = (org: string, abierto: boolean, bloques: string[] | null): Llamada => ({ sql: 'select public.abrir_cliente($1, $2, $3)', params: [org, abierto, bloques] })
    expect(await codigo(ensayo('', yo, cliente(MURLOTA, true, null)))).toBe('22023')
    expect(await codigo(ensayo('', yo, cliente(MURLOTA, false, null)))).toBe('22023')
    const baja = NO_ENTRA['organización dada de baja']!('', e.org)
    expect([await codigo(ensayo(baja, yo, abrir(true))), await codigo(ensayo(baja, yo, abrir(false)))]).toEqual(['22023', 'ok'])
    expect(await codigo(ensayo('', yo, cliente(e.orgSocio, true, ['caja'])))).toBe('23514')

    const ficha = async () => (await consultar(yo, 'select abierto, bloques_centro from public.clientes_portal where organizacion_id = $1', [e.orgSocio]))[0]
    const antes = await ficha()
    await consultar(yo, 'select public.abrir_cliente($1, false, null)', [e.orgSocio])
    expect(await ficha()).toEqual({ ...(antes as object), abierto: false })
    await consultar(yo, 'select public.abrir_cliente($1, true, null)', [e.orgSocio])
    expect(await ficha()).toEqual(antes)
  })

  it('un rol de cliente pide aviso publicado y una organización de cliente activa, también directo en la tabla; ponerle fin, no', async () => {
    const yo = u.admin_app!
    const nueva = (org: string): Llamada => ({ sql: `insert into public.membresias (persona_id, organizacion_id, rol) values ($1, $2, 'cliente_usuario')`, params: [e.clienteAjeno, org] })
    const cambiar = (que: string): Llamada => ({ sql: `update public.membresias set ${que} where persona_id = $1 returning id`, params: [e.cliente] })
    const fin = cambiar('hasta = public.hoy_mx()')
    const puedo = async (cambio: string, quien: string, org: string) => (await ensayo<{ r: boolean }>(cambio, quien, { sql: 'select public.puedo_crear_cliente($1) as r', params: [org] }))[0]!.r

    expect([await codigo(ensayo('', yo, nueva(e.org))), await puedo('', yo, e.org)]).toEqual(['ok', true])
    expect([await codigo(ensayo('', yo, nueva(MURLOTA))), await puedo('', yo, MURLOTA)]).toEqual(['42501', false])
    expect(await codigo(ensayo('', yo, cambiar(`organizacion_id = '${MURLOTA}'`)))).toBe('42501')
    const baja = NO_ENTRA['organización dada de baja']!('', e.org)
    for (const cambio of [SIN_AVISO, baja]) {
      expect([await codigo(ensayo(cambio, yo, nueva(e.org))), await puedo(cambio, yo, e.org)]).toEqual(['42501', false])
      expect(await ensayo(cambio, yo, fin)).toHaveLength(1)
      // Quitar una que empezó hoy también pasa su inicio a ayer, como hace la pantalla.
      const deHoy = `update public.membresias set desde = public.hoy_mx() where persona_id = '${e.cliente}';`
      expect(await ensayo(deHoy + cambio, yo, cambiar('desde = public.hoy_mx() - 1, hasta = public.hoy_mx() - 1'))).toHaveLength(1)
      const terminada = `update public.membresias set hasta = public.hoy_mx() where persona_id = '${e.cliente}';`
      expect(await codigo(ensayo(terminada + cambio, yo, cambiar('hasta = null')))).toBe('42501')
    }
    // Nadie más da cuentas.
    for (const quien of ['direccion', 'comercial', 'cliente_admin'] as const) {
      expect([await codigo(ensayo('', u[quien]!, nueva(e.org))), await puedo('', u[quien]!, e.org)], quien).toEqual(['42501', false])
    }
  })
})

describe('texto de las migraciones', () => {
  /** update … set y delete from sin where, sin contar comentarios ni textos entre comillas. */
  const sinWhere = (sql: string): string[] =>
    sql
      .replace(/--.*$/gm, '')
      .replace(/'(?:[^']|'')*'/g, "''")
      .split(';')
      .flatMap((parte) =>
        [...parte.matchAll(/\bupdate\s+(?:only\s+)?[\w."]+(?:\s+(?:as\s+)?\w+)?\s+set\b|\bdelete\s+from\b/gi)]
          .filter((m) => !/\bwhere\b/i.test(parte.slice(m.index)))
          .map((m) => parte.slice(m.index).trim()),
      )

  it('ningún update ni delete va sin where', () => {
    expect(sinWhere(`update a.b set c = 1; update a.b as x set c = 1; delete from a.b; update a.b set c = 'where'; -- where`)).toHaveLength(4)
    expect(sinWhere('update a.b set c = 1 where id; insert into a values (1) on conflict (id) do update set c = 1; create trigger t before update of rol on a.b')).toEqual([])
    const carpeta = fileURLToPath(new URL('../migrations/', import.meta.url))
    const nuevas = listarMigraciones().filter((archivo) => archivo >= '0036')
    expect(nuevas.length).toBeGreaterThan(0)
    for (const archivo of nuevas) expect(sinWhere(readFileSync(`${carpeta}${archivo}`, 'utf8')), archivo).toEqual([])
  })
})
