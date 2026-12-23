// @vitest-environment node
/**
 * Base de demostración completa: sustituto + migraciones + seeds + PERSONAS_DEMO + generarDatosDemo,
 * como la abre la app (pero en memoria). Cada persona de demostración entra con CONTRASENA_DEMO y
 * carga su perfil con las mismas consultas que src/lib/supabase/sesion.tsx.
 */
import {
  abrirBaseDemo,
  borrarIndexedDb,
  calcularHuella,
  MENSAJE_OTRA_PESTANA,
  ponerDatosAlDia,
  type BaseDemo,
} from '../src/lib/demo/baseLocal'
import { generarDatosDemo, sumarDias } from '../src/lib/demo/datos'
import { CONTRASENA_DEMO, crearClienteDemo } from '../src/lib/demo/clienteDemo'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import { fechaHoyMexico } from '../src/lib/supabase/tipos'

let base: BaseDemo

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: fechaHoyMexico() })
})

afterAll(async () => {
  await base?.cerrar()
})

describe('base de demostración con las personas y los datos inventados', () => {
  it('guarda la huella de construcción', async () => {
    const res = await base.db.query<{ valor: string }>(`select valor from demo_interno.meta where clave = 'huella'`)
    expect(res.rows[0]?.valor).toMatch(/^[0-9a-z]+$/)
    // demo_interno no lo ve la app: ni siquiera es un esquema expuesto (PGRST106, como la Data API).
    const cliente = crearClienteDemo({ obtenerBase: async () => base })
    await cliente.auth.signInWithPassword({ email: PERSONAS_DEMO[0]!.email, password: CONTRASENA_DEMO })
    const oculto = await cliente.schema('demo_interno').from('meta').select('valor')
    expect(oculto.data).toBeNull()
    expect(oculto.error?.code).toBe('PGRST106')
    // Y aunque lo fuera, authenticated no tiene permiso sobre sus tablas.
    const directo = await base
      .transaccion({ rol: 'authenticated', claims: { sub: PERSONAS_DEMO[0]!.id, role: 'authenticated' } }, (tx) =>
        tx.query('select valor from demo_interno.meta'),
      )
      .then(
        () => 'sin error',
        (error: { code?: string }) => error.code,
      )
    expect(directo).toBe('42501')
    // Se guarda con qué fecha se generaron los datos.
    const hoy = await base.db.query<{ valor: string }>(`select valor from demo_interno.meta where clave = 'hoy'`)
    expect(hoy.rows[0]?.valor).toBe(fechaHoyMexico())
  })

  it('cada persona entra y carga su perfil como sesion.tsx', async () => {
    for (const persona of PERSONAS_DEMO) {
      const cliente = crearClienteDemo({ obtenerBase: async () => base })
      const entrada = await cliente.auth.signInWithPassword({ email: persona.email, password: CONTRASENA_DEMO })
      expect(entrada.error, persona.email).toBeNull()
      expect(entrada.data.session?.user.app_metadata.must_change_password === true).toBe(persona.mustChangePassword === true)

      const uid = persona.id
      const [personaRes, membresiasRes, centrosRes] = await Promise.all([
        cliente.from('personas').select('*').eq('id', uid).maybeSingle(),
        cliente.from('membresias').select('*').eq('persona_id', uid),
        cliente.from('centros').select('id, codigo, nombre, activo').is('archivado_en', null).order('nombre'),
      ])
      expect(personaRes.error, persona.email).toBeNull()
      expect((personaRes.data as { nombre: string } | null)?.nombre).toBe(persona.nombre)
      expect(membresiasRes.error).toBeNull()
      const roles = (membresiasRes.data as { rol: string }[]).map((m) => m.rol).sort()
      // Con contraseña temporal pendiente, la base todavía no reconoce ningún rol (0013).
      const rolesReconocidos = persona.mustChangePassword ? [] : persona.roles
      expect(roles, persona.email).toEqual(rolesReconocidos.map((r) => r.rol).sort())
      expect(centrosRes.error).toBeNull()
      const codigos = (centrosRes.data as { codigo: string }[]).map((c) => c.codigo)
      if (persona.mustChangePassword) expect(codigos, persona.email).toEqual([])
      for (const { centroCodigo } of rolesReconocidos) {
        if (centroCodigo) expect(codigos, persona.email).toContain(centroCodigo)
      }
    }
  })
})

describe('calcularHuella', () => {
  it('cambia si cambia cualquier texto o cómo se parte', () => {
    expect(calcularHuella(['a', 'b'])).toBe(calcularHuella(['a', 'b']))
    expect(calcularHuella(['a', 'b'])).not.toBe(calcularHuella(['a', 'c']))
    expect(calcularHuella(['ab', 'c'])).not.toBe(calcularHuella(['a', 'bc']))
  })
})

describe('ponerDatosAlDia', () => {
  // Al final del archivo: agrega días a la base compartida.
  it('al abrir otro día agrega solo los días que faltan y respeta lo que ya había', async () => {
    const hoy = fechaHoyMexico()
    const contar = async (fecha: string) =>
      (
        await base.db.query<{ n: number }>(`select count(*)::int as n from public.tareas_rutina where fecha = $1::date`, [
          fecha,
        ])
      ).rows[0]?.n ?? 0
    const huellaTareas = async () =>
      (
        await base.db.query<{ h: string }>(
          `select md5(string_agg(id::text || estado::text || coalesce(creado_por::text, ''), ',' order by id)) as h
             from public.tareas_rutina where fecha < $1::date`,
          [hoy],
        )
      ).rows[0]?.h

    // El mismo día no hace nada.
    expect(await ponerDatosAlDia(base.db, generarDatosDemo, hoy)).toBe(false)
    // Si el reloj se atrasa, tampoco.
    expect(await ponerDatosAlDia(base.db, generarDatosDemo, sumarDias(hoy, -1))).toBe(false)

    const pasadoAntes = await huellaTareas()
    const hoyAntes = await contar(hoy)
    expect(await contar(sumarDias(hoy, 2))).toBe(0)

    const dentroDeDos = sumarDias(hoy, 2)
    expect(await ponerDatosAlDia(base.db, generarDatosDemo, dentroDeDos)).toBe(true)

    // Los días nuevos tienen historial y el «hoy» anterior ya se ve casi completo.
    expect(await contar(sumarDias(hoy, 1))).toBeGreaterThan(0)
    expect(await contar(dentroDeDos)).toBeGreaterThan(0)
    expect(await contar(hoy)).toBeGreaterThan(hoyAntes)
    // Lo de antes no cambió (on conflict do nothing).
    expect(await huellaTareas()).toBe(pasadoAntes)
    const meta = await base.db.query<{ valor: string }>(`select valor from demo_interno.meta where clave = 'hoy'`)
    expect(meta.rows[0]?.valor).toBe(dentroDeDos)
  })
})

describe('borrarIndexedDb', () => {
  it('no da por borrada una base que otra conexión tiene abierta: espera y, si se vence, avisa', async () => {
    const nombre = 'prueba-bloqueo-demo'
    const abierta = await new Promise<IDBDatabase>((resolver, rechazar) => {
      const solicitud = indexedDB.open(nombre, 1)
      solicitud.onsuccess = () => resolver(solicitud.result)
      solicitud.onerror = () => rechazar(solicitud.error)
    })
    // La otra conexión no cierra al recibir versionchange (como un PGlite de otra pestaña).
    abierta.onversionchange = null

    await expect(borrarIndexedDb(nombre, 50)).rejects.toThrow(MENSAJE_OTRA_PESTANA)

    // Al cerrar la otra conexión, el borrado termina.
    abierta.close()
    await expect(borrarIndexedDb(nombre, 1000)).resolves.toBeUndefined()
    const bases = await indexedDB.databases()
    expect(bases.map((b) => b.name)).not.toContain(nombre)
  })
})
