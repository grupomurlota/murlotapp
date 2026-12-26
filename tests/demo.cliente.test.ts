// @vitest-environment node
/**
 * Cliente de demostración (src/lib/demo/clienteDemo.ts) contra la base local PGlite en memoria.
 *
 * Usa personas y un generador de datos propios de la prueba (inventados, @ejemplo.test) para no
 * depender de src/lib/demo/personas.ts ni de datos.ts; la base lleva el mismo sustituto de
 * Supabase, todas las migraciones, seed.sql y seed/demo.sql que el modo demostración.
 */
import { abrirBaseDemo, type BaseDemo, type PersonaParaBase } from '../src/lib/demo/baseLocal'
import { CONTRASENA_DEMO, crearClienteDemo, registrarFuncionDemo, type ClienteDemo } from '../src/lib/demo/clienteDemo'
import { crearClienteDiferido } from '../src/lib/demo/clienteDiferido'
import { idTarea } from '../src/lib/routines/tareas'

const HOY = '2026-12-18'

const PERSONAS = {
  campoVer: {
    id: 'd1000000-0000-4000-8000-000000000001',
    email: 'campo.veranda@ejemplo.test',
    nombre: 'Rosa Campo Prueba',
    roles: [{ rol: 'campo', centroCodigo: 'VER' }],
  },
  campoCdmx: {
    id: 'd1000000-0000-4000-8000-000000000002',
    email: 'campo.cdmx@ejemplo.test',
    nombre: 'Luis Campo Prueba',
    roles: [{ rol: 'campo', centroCodigo: 'CDMX' }],
  },
  responsableVer: {
    id: 'd1000000-0000-4000-8000-000000000003',
    email: 'responsable.veranda@ejemplo.test',
    nombre: 'Marta Responsable Prueba',
    roles: [{ rol: 'responsable_centro', centroCodigo: 'VER' }],
  },
  direccion: {
    id: 'd1000000-0000-4000-8000-000000000004',
    email: 'direccion@ejemplo.test',
    nombre: 'Jaime Dirección Prueba',
    roles: [{ rol: 'direccion', centroCodigo: null }],
  },
  admin: {
    id: 'd1000000-0000-4000-8000-000000000005',
    email: 'admin@ejemplo.test',
    nombre: 'Sara Admin Prueba',
    roles: [{ rol: 'admin_app', centroCodigo: null }],
  },
  nueva: {
    id: 'd1000000-0000-4000-8000-000000000006',
    email: 'nueva@ejemplo.test',
    nombre: 'Elena Nueva Prueba',
    roles: [{ rol: 'campo', centroCodigo: 'VER' }],
    mustChangePassword: true,
  },
} satisfies Record<string, PersonaParaBase>

let base: BaseDemo
let generadorLlamado: string | null = null

beforeAll(async () => {
  base = await abrirBaseDemo({
    enMemoria: true,
    hoy: HOY,
    personas: Object.values(PERSONAS),
    generarDatos: async (db, { hoy }) => {
      generadorLlamado = hoy
      // Un dato del generador, para comprobar que corre como superusuario después de las personas.
      await db.query(`update public.personas set celular = '5500000000' where id = $1`, [PERSONAS.campoVer.id])
    },
  })
})

afterAll(async () => {
  await base?.cerrar()
})

function nuevoCliente(): ClienteDemo {
  return crearClienteDemo({ obtenerBase: async () => base })
}

async function entrarComo(persona: PersonaParaBase): Promise<ClienteDemo> {
  const cliente = nuevoCliente()
  const { error } = await cliente.auth.signInWithPassword({ email: persona.email, password: CONTRASENA_DEMO })
  if (error) throw new Error(`No pudo entrar ${persona.email}: ${error.message}`)
  return cliente
}

async function idCentro(codigo: string): Promise<string> {
  const res = await base.db.query<{ id: string }>('select id from public.centros where codigo = $1', [codigo])
  return res.rows[0]!.id
}

describe('base local de demostración', () => {
  it('se construye con personas, membresías y el generador de datos', async () => {
    expect(generadorLlamado).toBe(HOY)
    const usuarios = await base.db.query<{ n: number }>(`select count(*)::int as n from auth.users where email like '%@ejemplo.test'`)
    expect(usuarios.rows[0]?.n).toBe(Object.keys(PERSONAS).length)
    const membresias = await base.db.query<{ n: number }>('select count(*)::int as n from public.membresias')
    expect(membresias.rows[0]?.n).toBe(Object.keys(PERSONAS).length)
    const celular = await base.db.query<{ celular: string }>('select celular from public.personas where id = $1', [
      PERSONAS.campoVer.id,
    ])
    expect(celular.rows[0]?.celular).toBe('5500000000')
  })
})

describe('auth', () => {
  it('signInWithPassword acepta la contraseña de demostración y rechaza otra como Supabase', async () => {
    const cliente = nuevoCliente()
    const mala = await cliente.auth.signInWithPassword({ email: PERSONAS.campoVer.email, password: 'otra-cosa' })
    expect(mala.error).toMatchObject({ message: 'Invalid login credentials', status: 400 })
    expect(mala.data.session).toBeNull()

    const desconocida = await cliente.auth.signInWithPassword({ email: 'nadie@ejemplo.test', password: CONTRASENA_DEMO })
    expect(desconocida.error?.message).toBe('Invalid login credentials')

    const eventos: string[] = []
    const { data: suscripcion } = cliente.auth.onAuthStateChange((evento) => {
      eventos.push(evento)
    })
    // Mayúsculas y espacios no importan, igual que en Supabase.
    const buena = await cliente.auth.signInWithPassword({ email: '  CAMPO.Veranda@ejemplo.test ', password: CONTRASENA_DEMO })
    expect(buena.error).toBeNull()
    expect(buena.data.user?.id).toBe(PERSONAS.campoVer.id)
    expect(buena.data.session?.user.app_metadata).toMatchObject({ provider: 'email' })

    const { data } = await cliente.auth.getSession()
    expect(data.session?.user.id).toBe(PERSONAS.campoVer.id)
    expect((await cliente.auth.getUser()).data.user?.email).toBe(PERSONAS.campoVer.email)

    await cliente.auth.signOut({ scope: 'local' })
    expect((await cliente.auth.getSession()).data.session).toBeNull()
    await new Promise((r) => setTimeout(r, 0))
    expect(eventos).toEqual(expect.arrayContaining(['SIGNED_IN', 'SIGNED_OUT']))
    suscripcion.subscription.unsubscribe()
  })

  it('cambio obligatorio de contraseña: updateUser + rpc marcar_contrasena_cambiada + refreshSession', async () => {
    const cliente = await entrarComo(PERSONAS.nueva)
    expect((await cliente.auth.getSession()).data.session?.user.app_metadata.must_change_password).toBe(true)

    // Con la contraseña temporal todavía igual, la base no deja quitar la marca (0003).
    const antes = await cliente.rpc('marcar_contrasena_cambiada')
    expect(antes.error?.code).toBe('MU001')

    const misma = await cliente.auth.updateUser({ password: CONTRASENA_DEMO })
    expect(misma.error?.code).toBe('same_password')

    const cambio = await cliente.auth.updateUser({ password: 'una-contrasena-nueva' })
    expect(cambio.error).toBeNull()

    const marca = await cliente.rpc('marcar_contrasena_cambiada')
    expect(marca.error).toBeNull()
    expect(marca.data).toBeNull()

    const refresco = await cliente.auth.refreshSession()
    expect(refresco.error).toBeNull()
    expect(refresco.data.session?.user.app_metadata.must_change_password).toBeUndefined()

    // La contraseña nueva también sirve para entrar.
    const otra = nuevoCliente()
    const entrada = await otra.auth.signInWithPassword({ email: PERSONAS.nueva.email, password: 'una-contrasena-nueva' })
    expect(entrada.error).toBeNull()
  })

  it('sin sesión las consultas corren como anon', async () => {
    const cliente = nuevoCliente()
    const { data, error, status } = await cliente.from('centros').select('id')
    // anon no tiene permiso sobre las tablas (0001 lo quita): error 42501 con status 401.
    // No se acepta `[]`: eso es lo que vería un `authenticated` sin sub, y no probaría el rol.
    expect(data).toBeNull()
    expect(error?.code).toBe('42501')
    expect(status).toBe(401)
  })
})

describe('from().select()', () => {
  it('aplica RLS: campo de Veranda no ve parvadas de CDMX', async () => {
    const cliente = await entrarComo(PERSONAS.campoVer)
    const ver = await idCentro('VER')
    const { data, error, status } = await cliente.from('parvadas').select()
    expect(error).toBeNull()
    expect(status).toBe(200)
    const filas = data as { centro_id: string }[]
    expect(filas.length).toBeGreaterThan(0)
    expect(filas.every((f) => f.centro_id === ver)).toBe(true)

    const cdmx = await idCentro('CDMX')
    const directo = await cliente.from('parvadas').select('id').eq('centro_id', cdmx)
    expect(directo.data).toEqual([])
  })

  it('columnas, eq, in, is, order, limit, count, single y maybeSingle', async () => {
    const cliente = await entrarComo(PERSONAS.direccion)
    const { data, error, count } = await cliente
      .from('parvadas')
      .select('id, codigo, etapa', { count: 'exact' })
      .in('etapa', ['reproductora', 'postura'])
      .is('archivado_en', null)
      .order('codigo', { ascending: false })
      .limit(2)
    expect(error).toBeNull()
    const filas = data as { id: string; codigo: string; etapa: string }[]
    expect(filas).toHaveLength(2)
    expect(Object.keys(filas[0]!).sort()).toEqual(['codigo', 'etapa', 'id'])
    expect(filas.map((f) => f.codigo)).toEqual([...filas.map((f) => f.codigo)].sort().reverse())
    expect(filas.every((f) => ['reproductora', 'postura'].includes(f.etapa))).toBe(true)
    // count cuenta todo lo filtrado, sin el límite.
    expect(count).toBe(4)

    const una = await cliente.from('parvadas').select('codigo').eq('id', 'de000000-0000-4000-8000-000000000306').single()
    expect(una.data).toEqual({ codigo: 'POS-2026-14' })

    const ninguna = await cliente.from('parvadas').select('codigo').eq('codigo', 'NO-EXISTE').maybeSingle()
    expect(ninguna).toMatchObject({ data: null, error: null })

    const varias = await cliente.from('parvadas').select('codigo').single()
    expect(varias.error?.code).toBe('PGRST116')
    expect(varias.status).toBe(406)

    const rango = await cliente.from('parvadas').select('codigo').order('codigo').range(1, 2)
    expect(rango.data).toHaveLength(2)

    const parecido = await cliente.from('parvadas').select('codigo').ilike('codigo', 'rep-%')
    expect((parecido.data as unknown[]).length).toBe(3)

    // Fechas como texto ISO, igual que PostgREST.
    const fecha = await cliente.from('parvadas').select('fecha_nacimiento, creado_en').eq('codigo', 'POS-2026-14').single()
    const fila = fecha.data as { fecha_nacimiento: string; creado_en: string }
    expect(fila.fecha_nacimiento).toBe('2026-04-06')
    expect(fila.creado_en).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
  })

  it('schema("finanzas") consulta otro esquema con sus permisos', async () => {
    // Un movimiento de caja chica de CDMX capturado por campo de CDMX (como superusuario, sin RLS).
    // Monto inventado de caja chica: no es facturación, crédito ni utilidad.
    const idMovimiento = 'd2000000-0000-4000-8000-000000000001'
    await base.db.query(
      `insert into finanzas.movimientos_caja (id, centro_id, fecha, concepto, categoria, tipo, monto, creado_por)
       values ($1::uuid, $2::uuid, $3::date, 'Escobas de prueba', 'Limpieza', 'gasto', 100, $4::uuid)
       on conflict (id) do nothing`,
      [idMovimiento, await idCentro('CDMX'), HOY, PERSONAS.campoCdmx.id],
    )
    const existe = await base.db.query<{ n: number }>('select count(*)::int as n from finanzas.movimientos_caja where id = $1', [
      idMovimiento,
    ])
    expect(existe.rows[0]?.n).toBe(1)

    // Campo de Veranda no lo ve (ni de otro centro ni de otra persona).
    const campoVer = await entrarComo(PERSONAS.campoVer)
    const ajeno = await campoVer.schema('finanzas').from('movimientos_caja').select('id').eq('id', idMovimiento)
    expect(ajeno.error).toBeNull()
    expect(ajeno.data).toEqual([])

    // Quien lo capturó sí lo ve.
    const campoCdmx = await entrarComo(PERSONAS.campoCdmx)
    const propio = await campoCdmx.schema('finanzas').from('movimientos_caja').select('id').eq('id', idMovimiento)
    expect(propio.error).toBeNull()
    expect(propio.data).toEqual([{ id: idMovimiento }])

    // Dirección ve todo.
    const direccion = await entrarComo(PERSONAS.direccion)
    const todo = await direccion.schema('finanzas').from('movimientos_caja').select('id').eq('id', idMovimiento)
    expect(todo.error).toBeNull()
    expect(todo.data).toEqual([{ id: idMovimiento }])

    // admin_app no tiene rol de finanzas: tampoco lo ve.
    const admin = await entrarComo(PERSONAS.admin)
    const sinRol = await admin.schema('finanzas').from('movimientos_caja').select('id').eq('id', idMovimiento)
    expect(sinRol.data).toEqual([])
  })

  it('solo deja consultar los esquemas que expone la Data API (public y finanzas)', async () => {
    const cliente = await entrarComo(PERSONAS.direccion)
    for (const nombre of ['storage', 'auth', 'extensions', 'pg_catalog', 'information_schema', 'demo_interno']) {
      const tabla = await cliente.schema(nombre).from('objects').select('name')
      expect(tabla.data).toBeNull()
      expect(tabla.error?.code).toBe('PGRST106')
      expect(tabla.status).toBe(406)
      const funcion = await cliente.schema(nombre).rpc('uid')
      expect(funcion.error?.code).toBe('PGRST106')
    }
  })

  it('rechaza relaciones anidadas con un error claro', async () => {
    const cliente = await entrarComo(PERSONAS.direccion)
    const { data, error } = await cliente.from('parvadas').select('id, areas(nombre)')
    expect(data).toBeNull()
    expect(error?.message).toMatch(/relaciones anidadas/)
  })
})

describe('seguridad del SQL generado', () => {
  it('rechaza identificadores maliciosos sin tocar la base', async () => {
    const cliente = await entrarComo(PERSONAS.direccion)
    const tabla = await cliente.from('parvadas; drop table x').select()
    expect(tabla.error?.code).toBe('PGRST100')
    const columna = await cliente.from('parvadas').select('id; drop table public.parvadas')
    expect(columna.error?.code).toBe('PGRST100')
    const filtro = await cliente.from('parvadas').select('id').eq('id = id or 1=1 --', 'x')
    expect(filtro.error?.code).toBe('PGRST100')
    const orden = await cliente.from('parvadas').select('id').order('codigo desc; drop table x')
    expect(orden.error?.code).toBe('PGRST100')
    const esquema = await cliente.schema('public"; drop schema public; --').from('parvadas').select()
    expect(esquema.error?.code).toBe('PGRST100')
    const funcion = await cliente.rpc('hoy_mx(); drop table x; --')
    expect(funcion.error?.code).toBe('PGRST100')

    const siguen = await base.db.query<{ n: number }>('select count(*)::int as n from public.parvadas')
    expect(siguen.rows[0]?.n).toBe(6)
  })

  it('los valores con comillas se guardan tal cual (van como parámetros)', async () => {
    const cliente = await entrarComo(PERSONAS.responsableVer)
    const ver = await idCentro('VER')
    const raro = `Revisión "general" de O'Brien; drop table public.parvadas; -- \\ $1 '); select 1; --`
    const { data, error } = await cliente
      .from('plan_semanal')
      .update({ actividad: raro })
      .eq('centro_id', ver)
      .eq('dia_semana', 1)
      .select('actividad')
    expect(error).toBeNull()
    expect(data).toEqual([{ actividad: raro }])
    const leido = await cliente.from('plan_semanal').select('actividad').eq('centro_id', ver).eq('actividad', raro)
    expect(leido.data).toEqual([{ actividad: raro }])
  })
})

describe('escrituras', () => {
  it('insert/upsert idempotente de tareas_rutina con el id v5 correcto', async () => {
    const cliente = await entrarComo(PERSONAS.campoVer)
    const ver = await idCentro('VER')
    const plantillas = await base.db.query<{ id: string; codigo: string; version: number }>(
      `select id, codigo, version from public.plantillas_rutina
        where vigente and por = 'centro' and 'VER' = any (centros) and 'campo' = any (roles_captura)
        order by codigo limit 1`,
    )
    const plantilla = plantillas.rows[0]
    expect(plantilla).toBeDefined()
    const tarea = {
      id: idTarea(ver, plantilla!.codigo, HOY),
      centro_id: ver,
      plantilla_id: plantilla!.id,
      plantilla_version: plantilla!.version,
      fecha: HOY,
    }

    const primera = await cliente
      .from('tareas_rutina')
      .upsert(tarea, { onConflict: 'id', ignoreDuplicates: true })
      .select('id, estado')
    expect(primera.error).toBeNull()
    expect(primera.status).toBe(201)
    expect(primera.data).toEqual([{ id: tarea.id, estado: 'pendiente' }])

    // Reenviar no duplica ni falla.
    const segunda = await cliente.from('tareas_rutina').upsert(tarea, { onConflict: 'id', ignoreDuplicates: true }).select('id')
    expect(segunda.error).toBeNull()
    expect(segunda.data).toEqual([])
    const sinSelect = await cliente.from('tareas_rutina').upsert([tarea], { onConflict: 'id', ignoreDuplicates: true })
    expect(sinSelect).toMatchObject({ data: null, error: null })

    const cuantas = await base.db.query<{ n: number }>('select count(*)::int as n from public.tareas_rutina where id = $1', [tarea.id])
    expect(cuantas.rows[0]?.n).toBe(1)

    // Un id que no corresponde (por ejemplo, el de mañana) lo rechaza la base.
    const falsa = await cliente.from('tareas_rutina').insert({ ...tarea, id: idTarea(ver, plantilla!.codigo, '2026-12-19') })
    expect(falsa.error?.code).toBe('22023')

    // upsert con fusión: cambia el estado de la existente.
    const fusion = await cliente
      .from('tareas_rutina')
      .upsert({ ...tarea, estado: 'borrador' }, { onConflict: 'id' })
      .select('estado')
      .single()
    expect(fusion.error).toBeNull()
    expect(fusion.data).toEqual({ estado: 'borrador' })
  })

  it('error de RLS trae code 42501 (campo no da de alta parvadas)', async () => {
    const cliente = await entrarComo(PERSONAS.campoVer)
    const ver = await idCentro('VER')
    const { data, error, status } = await cliente.from('parvadas').insert({
      centro_id: ver,
      codigo: 'NO-PERMITIDA',
      fecha_nacimiento: HOY,
    })
    expect(data).toBeNull()
    expect(error?.code).toBe('42501')
    expect(error?.message).toMatch(/row-level security/)
    expect(status).toBe(403)
  })

  it('update y delete exigen filtro', async () => {
    const cliente = await entrarComo(PERSONAS.responsableVer)
    const update = await cliente.from('plan_semanal').update({ actividad: 'Todo igual' })
    expect(update.error).toMatchObject({ code: '21000', message: 'UPDATE requires a WHERE clause' })
    const borrar = await cliente.from('plan_semanal').delete()
    expect(borrar.error).toMatchObject({ code: '21000', message: 'DELETE requires a WHERE clause' })
    const ver = await idCentro('VER')
    const siguen = await base.db.query<{ n: number }>(
      `select count(*)::int as n from public.plan_semanal where centro_id = $1 and actividad = 'Todo igual'`,
      [ver],
    )
    expect(siguen.rows[0]?.n).toBe(0)
  })

  it('convierte jsonb, text[] y arreglos de enum (rol_app[])', async () => {
    // En la app nadie escribe directo esta tabla; aquí se prueba solo cómo traduce los tipos el cliente.
    await base.db.exec('grant insert on public.plantillas_rutina to authenticated')
    const cliente = await entrarComo(PERSONAS.admin)
    const plantilla = {
      codigo: 'R-99',
      version: 1,
      nombre: 'Rutina de prueba "demo"',
      modulo: 'general',
      centros: ['VER', 'CDMX'],
      frecuencia: { tipo: 'semanal', dias: [1, 4] },
      por: 'centro',
      roles_captura: ['campo', 'responsable_centro'],
      campos: [{ id: 'aves', etiqueta: 'Aves, "vivas"', tipo: 'entero', min: 0 }],
      validaciones: [],
      foto: 'no',
      fase: 1,
    }
    const { data, error } = await cliente
      .from('plantillas_rutina')
      .insert(plantilla)
      .select('codigo, centros, frecuencia, roles_captura, campos, validaciones')
      .single()
    expect(error).toBeNull()
    expect(data).toEqual({
      codigo: 'R-99',
      centros: ['VER', 'CDMX'],
      frecuencia: { tipo: 'semanal', dias: [1, 4] },
      roles_captura: ['campo', 'responsable_centro'],
      campos: plantilla.campos,
      validaciones: [],
    })
    const tipos = await base.db.query<{ es_arreglo: boolean }>(
      `select 'campo'::public.rol_app = any (roles_captura) as es_arreglo from public.plantillas_rutina where codigo = 'R-99'`,
    )
    expect(tipos.rows[0]?.es_arreglo).toBe(true)
    await base.db.exec('revoke insert on public.plantillas_rutina from authenticated')
  })
})

describe('rpc', () => {
  it('función escalar con argumentos con nombre', async () => {
    const cliente = await entrarComo(PERSONAS.campoVer)
    const ver = await idCentro('VER')
    const { data, error } = await cliente.rpc('id_tarea', {
      centro: ver,
      codigo_plantilla: 'R-01',
      fecha: HOY,
      lugar: null,
    })
    expect(error).toBeNull()
    expect(data).toBe(idTarea(ver, 'R-01', HOY))

    const hoy = await cliente.rpc('hoy_mx')
    expect(hoy.data).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('función inexistente o sin permiso', async () => {
    const cliente = await entrarComo(PERSONAS.campoVer)
    const noExiste = await cliente.rpc('no_existe', { a: 1 })
    expect(noExiste.error?.code).toBe('PGRST202')
    const sinPermiso = await cliente.rpc('exigir_cambio_de_contrasena', { usuario: PERSONAS.campoVer.id })
    expect(sinPermiso.error?.code).toBe('42501')
  })
})

describe('storage', () => {
  it('upload idempotente, download, createSignedUrl y remove respetando las políticas', async () => {
    await base.db.exec(`
      insert into storage.buckets (id, name, public) values ('evidencias-prueba', 'evidencias-prueba', false);
      create policy prueba_leer on storage.objects for select to authenticated using (bucket_id = 'evidencias-prueba');
      create policy prueba_subir on storage.objects for insert to authenticated with check (bucket_id = 'evidencias-prueba');
      create policy prueba_actualizar on storage.objects for update to authenticated using (bucket_id = 'evidencias-prueba');
      create policy prueba_borrar on storage.objects for delete to authenticated using (bucket_id = 'evidencias-prueba');
    `)
    const cliente = await entrarComo(PERSONAS.campoVer)
    const bucket = cliente.storage.from('evidencias-prueba')
    const ruta = 'VER/2026-12/foto.jpg'
    const subida = await bucket.upload(ruta, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))
    expect(subida.error).toBeNull()
    expect(subida.data?.path).toBe(ruta)

    const repetida = await bucket.upload(ruta, new Blob([new Uint8Array([9])]))
    expect(repetida.error?.message).toBe('The resource already exists')

    const reemplazo = await bucket.upload(ruta, new Blob([new Uint8Array([4, 5])], { type: 'image/jpeg' }), { upsert: true })
    expect(reemplazo.error).toBeNull()

    const bajada = await bucket.download(ruta)
    expect(bajada.error).toBeNull()
    expect([...new Uint8Array(await bajada.data!.arrayBuffer())]).toEqual([4, 5])
    expect(bajada.data!.type).toBe('image/jpeg')

    const url = await bucket.createSignedUrl(ruta, 60)
    expect(url.data?.signedUrl).toBeTruthy()

    const otroBucket = await cliente.storage.from('no-existe').upload('a.txt', 'hola')
    expect(otroBucket.error).not.toBeNull()

    const borrado = await bucket.remove([ruta])
    expect(borrado.data).toEqual([{ name: ruta, bucket_id: 'evidencias-prueba' }])
    expect((await bucket.download(ruta)).error?.message).toBe('Object not found')
  })
})

describe('functions.invoke', () => {
  it('usa el manejador registrado y da un error claro si no hay', async () => {
    const quitar = registrarFuncionDemo('eco-prueba', async (body, { usuario, comoServicio }) => {
      const res = await comoServicio((db) => db.query<{ n: number }>('select count(*)::int as n from auth.users'))
      return { body, usuario: usuario?.id ?? null, usuarios: res.rows[0]?.n }
    })
    const cliente = await entrarComo(PERSONAS.admin)
    const { data, error } = await cliente.functions.invoke('eco-prueba', { body: { hola: 'mundo' } })
    expect(error).toBeNull()
    expect(data).toEqual({ body: { hola: 'mundo' }, usuario: PERSONAS.admin.id, usuarios: Object.keys(PERSONAS).length })
    quitar()

    const sinManejador = await cliente.functions.invoke('eco-prueba')
    expect(sinManejador.data).toBeNull()
    expect(sinManejador.error?.message).toMatch(/no tiene manejador/)
  })
})

describe('cliente diferido', () => {
  it('repite la cadena de llamadas en el cliente real al esperar el resultado', async () => {
    let cargas = 0
    const real = nuevoCliente()
    const diferido = crearClienteDiferido<ClienteDemo>(async () => {
      cargas++
      return real
    })
    const avisos: string[] = []
    const { data: sub } = diferido.auth.onAuthStateChange((evento) => {
      avisos.push(evento)
    })
    expect(typeof sub.subscription.unsubscribe).toBe('function')
    expect(cargas).toBe(1)

    const entrada = await diferido.auth.signInWithPassword({ email: PERSONAS.direccion.email, password: CONTRASENA_DEMO })
    expect(entrada.error).toBeNull()
    const { data } = await diferido.from('centros').select('codigo').eq('codigo', 'VER')
    expect(data).toEqual([{ codigo: 'VER' }])
    expect(cargas).toBe(1)
    expect(avisos).toContain('SIGNED_IN')
    sub.subscription.unsubscribe()
  })
})
