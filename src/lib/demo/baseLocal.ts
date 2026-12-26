/**
 * Base local del modo demostración (docs/TECNICO-PILOTO.md §10).
 *
 * PGlite (PostgreSQL en WebAssembly) guardado en IndexedDB (`idb://murlotapp-demo`); en pruebas,
 * en memoria. Si la base es nueva o cambió la huella de lo que la construye (sustituto de Supabase,
 * migraciones, seeds, personas y generador de datos), se borra y se crea desde cero:
 *
 *   1. supabase/sustituto/supabase-local.sql (el mismo que usan las pruebas de permisos)
 *   2. TODAS las migraciones de supabase/migrations, en orden por nombre
 *   3. supabase/seed/seed.sql y supabase/seed/demo.sql
 *   4. los clientes inventados, con el portal abierto (src/lib/demo/datosClientes.ts), y las personas de
 *      demostración (auth.users + personas + membresias), como superusuario; después, su biblioteca, casos y
 *      solicitudes (src/lib/demo/datosPortal.ts), y los pedidos de una empresa y el programa de un gobierno
 *      (src/lib/demo/datosPedidosProgramas.ts)
 *   5. el historial inventado de src/lib/demo/datos.ts
 *
 * Este módulo es ligero: PGlite, el SQL y los datos de demostración se cargan con import()
 * dinámico solo al abrir la base, así que nada de eso entra al paquete principal.
 *
 * Todo pasa por un candado: PGlite tiene una sola conexión y las transacciones con
 * `set local role` no deben mezclarse.
 *
 * Una sola pestaña a la vez: dos pestañas no pueden montar cada una su PostgreSQL sobre los mismos
 * archivos de IndexedDB. Quien abre la base retiene un candado entre pestañas (`navigator.locks`,
 * «murlotapp-demo»). Si otra pestaña lo tiene, se le pide por un BroadcastChannel que cierre su base
 * y lo suelte; esa pestaña deja de usar la demostración hasta que se recargue («la última que se
 * abre gana»). Si no lo suelta a tiempo, se responde con un error que pide cerrar las otras pestañas.
 *
 * Cada día: el historial inventado es relativo a «hoy». Al abrir una base ya construida en otro día,
 * se vuelve a correr el generador con la fecha nueva desde el «hoy» anterior; como es idempotente
 * (`on conflict do nothing`), solo agrega los días que faltan y respeta lo que se capturó.
 */
import type { PGlite, Transaction } from '@electric-sql/pglite'
import type { RolApp } from '../supabase/roles'
import { fechaHoyMexico } from '../supabase/tipos'
import { Candado } from './candado'
import { sembrarClientesDemo } from './datosClientes'
import { sembrarPedidosYProgramasDemo } from './datosPedidosProgramas'
import { sembrarPortalDemo } from './datosPortal'
import { ErrorDemo } from './errores'

/** Directorio de PGlite en IndexedDB. */
export const DIRECTORIO_BASE_DEMO = 'idb://murlotapp-demo'
/** Nombre real de la base de IndexedDB que crea PGlite para ese directorio (IDBFS monta en /pglite/<nombre>). */
const NOMBRES_INDEXEDDB = ['/pglite/murlotapp-demo', 'murlotapp-demo']
/** Llave de localStorage con la sesión de demostración (la usa también authDemo.ts). */
export const CLAVE_SESION_DEMO = 'murlotapp-demo-sesion'
/** Contraseña de todas las personas de demostración (se reexporta como CONTRASENA_DEMO). */
export const CONTRASENA_DEMO_BASE = 'demostracion'

/**
 * Súbelo si cambia la forma en que se construye la base (por ejemplo, las tablas de demo_interno)
 * para obligar a reconstruirla en los celulares que ya la tienen.
 */
const VERSION_CONSTRUCCION = 3

/**
 * Huella de los archivos del generador de datos (datos*.ts, azar.ts y el motor de tareas), que
 * vite.config.ts calcula al compilar. `generarDatos.toString()` no basta: en producción el código
 * está minificado y no cambia si cambian las funciones que llama.
 */
const HUELLA_GENERADOR: string = String(import.meta.env.VITE_HUELLA_GENERADOR_DEMO ?? '')

/** Candado entre pestañas y canal para pedir a la otra pestaña que suelte la base. */
const NOMBRE_CANDADO_PESTANAS = 'murlotapp-demo'
const NOMBRE_CANAL_PESTANAS = 'murlotapp-demo'
/** Cuánto se espera a que otra pestaña suelte la base o a que IndexedDB termine de borrarla. */
const ESPERA_OTRA_PESTANA_MS = 15_000

/** Mensaje cuando otra pestaña no suelta la base de demostración. */
export const MENSAJE_OTRA_PESTANA =
  'La demostración está abierta en otra pestaña o ventana. Hay que cerrarla y volver a intentar.'
/** Mensaje en la pestaña que cedió la base a otra. */
export const MENSAJE_CEDIDA = 'La demostración se abrió en otra pestaña. Para seguir aquí hay que recargar esta.'
/** Evento (en globalThis) cuando esta pestaña cede la base a otra; lo escucha AvisoDemo. */
export const EVENTO_DEMO_CEDIDA = 'murlotapp-demo-cedida'

/** Persona de demostración tal como la define src/lib/demo/personas.ts (PERSONAS_DEMO). */
export interface PersonaParaBase {
  id: string
  email: string
  nombre: string
  /** Un rol de cliente va sin centro y con su organización. */
  roles: readonly { rol: RolApp; centroCodigo: string | null; organizacionId?: string }[]
  descripcion?: string
  mustChangePassword?: boolean
}

/** Lo mínimo que recibe el generador de datos (src/lib/demo/datos.ts). Corre como superusuario. */
export interface EjecutorSql {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>
  exec(sql: string): Promise<unknown>
}

export type GeneradorDatosDemo = (db: EjecutorSql, opciones: { hoy: string; desde?: string }) => Promise<void>

/** Con qué rol corre una transacción. `superusuario` = sin cambiar de rol (sin RLS); solo para preparar datos. */
export type RolSql = 'anon' | 'authenticated' | 'service_role' | 'superusuario'

export interface ContextoSql {
  rol: RolSql
  /** Claims del JWT (sub, role, email, app_metadata, ...). */
  claims: Record<string, unknown>
}

export interface BaseDemo {
  /** Corre fn con el candado puesto, dentro de una transacción con el rol y los claims indicados. */
  transaccion<T>(contexto: ContextoSql, fn: (tx: Transaction) => Promise<T>): Promise<T>
  /** Conexión directa (sin candado). Solo para pruebas y diagnóstico. */
  readonly db: PGlite
  cerrar(): Promise<void>
}

export interface OpcionesBaseDemo {
  /**
   * Solo con IndexedDB: qué hacer cuando otra pestaña pide la base. Debe cerrar esta base
   * (`cerrar()`), que suelta el candado entre pestañas.
   */
  alPedirCeder?: () => void
  /** En memoria (pruebas). Por omisión: en memoria si es Vitest o si no hay IndexedDB. */
  enMemoria?: boolean
  /** Fecha AAAA-MM-DD de «hoy» para el generador de datos. Por omisión, hoy en México. */
  hoy?: string
  /** Para pruebas: personas en lugar de las de src/lib/demo/personas.ts. */
  personas?: readonly PersonaParaBase[]
  /** Para pruebas: generador en lugar del de src/lib/demo/datos.ts. */
  generarDatos?: GeneradorDatosDemo
}

// -------------------------------------------------------------------------------------------
// Fuentes de SQL (se cargan solo al abrir la base)
// -------------------------------------------------------------------------------------------

const MIGRACIONES = import.meta.glob<string>('/supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: false,
})

interface FuentesSql {
  sustituto: string
  migraciones: { nombre: string; sql: string }[]
  seed: string
  seedDemo: string
}

async function cargarFuentesSql(): Promise<FuentesSql> {
  const [sustituto, seed, seedDemo, migraciones] = await Promise.all([
    import('../../../supabase/sustituto/supabase-local.sql?raw').then((m) => m.default),
    import('../../../supabase/seed/seed.sql?raw').then((m) => m.default),
    import('../../../supabase/seed/demo.sql?raw').then((m) => m.default),
    Promise.all(
      Object.keys(MIGRACIONES)
        .sort()
        .map(async (ruta) => ({ nombre: ruta.split('/').pop() ?? ruta, sql: await MIGRACIONES[ruta]!() })),
    ),
  ])
  return { sustituto, seed, seedDemo, migraciones }
}

async function cargarPersonas(): Promise<readonly PersonaParaBase[]> {
  const modulo = await import('./personas')
  return modulo.PERSONAS_DEMO
}

async function cargarGenerador(): Promise<GeneradorDatosDemo> {
  const modulo = await import('./datos')
  return modulo.generarDatosDemo as GeneradorDatosDemo
}

// -------------------------------------------------------------------------------------------
// Huella: si cambia cualquier cosa que construye la base, se reconstruye
// -------------------------------------------------------------------------------------------

/** Hash no criptográfico de 53 bits (cyrb53). Basta para detectar cambios. */
export function calcularHuella(textos: readonly string[]): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (const texto of textos) {
    for (let i = 0; i < texto.length; i++) {
      const c = texto.charCodeAt(i)
      h1 = Math.imul(h1 ^ c, 2654435761)
      h2 = Math.imul(h2 ^ c, 1597334677)
    }
    // Separador para que ['ab', 'c'] y ['a', 'bc'] den distinto.
    h1 = Math.imul(h1 ^ 0x1f, 2654435761)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

// -------------------------------------------------------------------------------------------
// Construcción
// -------------------------------------------------------------------------------------------

/** Tablas propias del modo demostración. Fuera de public: anon y authenticated no las ven. */
const SQL_DEMO_INTERNO = /* sql */ `
create schema demo_interno;
revoke all on schema demo_interno from public;

create table demo_interno.meta (
  clave text primary key,
  valor text not null
);

-- Contenido de los archivos de Storage (storage.objects guarda solo la fila, con sus permisos).
create table demo_interno.archivos (
  bucket_id text not null,
  name text not null,
  tipo text not null default 'application/octet-stream',
  datos bytea not null,
  actualizado_en timestamptz not null default now(),
  primary key (bucket_id, name)
);

alter table demo_interno.meta enable row level security;
alter table demo_interno.archivos enable row level security;
revoke all on demo_interno.meta, demo_interno.archivos from public, anon, authenticated, service_role;
`

async function insertarPersonas(db: PGlite, personas: readonly PersonaParaBase[]): Promise<void> {
  for (const persona of personas) {
    if (!persona.email.endsWith('@ejemplo.test')) {
      throw new Error(`Las personas de demostración usan correos @ejemplo.test (recibí ${persona.email}).`)
    }
    // SUPUESTO: en la base de demostración la contraseña se guarda como md5(id || ':' || contraseña),
    // sin bcrypt. Solo existe en este dispositivo y solo para datos inventados.
    await db.query(
      `insert into auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
       values ($1::uuid, lower($2), md5($1::text || ':' || $3::text), $4::jsonb, $5::jsonb)`,
      [
        persona.id,
        persona.email,
        CONTRASENA_DEMO_BASE,
        JSON.stringify({ provider: 'email', providers: ['email'] }),
        JSON.stringify({ nombre: persona.nombre }),
      ],
    )
    await db.query(`insert into public.personas (id, nombre, correo, activa) values ($1::uuid, $2, lower($3), true)`, [
      persona.id,
      persona.nombre,
      persona.email,
    ])
    for (const { rol, centroCodigo, organizacionId } of persona.roles) {
      if (centroCodigo) {
        const centro = await db.query('select 1 from public.centros where codigo = $1', [centroCodigo])
        if (centro.rows.length === 0) throw new Error(`No existe el centro ${centroCodigo} (persona ${persona.email}).`)
      }
      // SUPUESTO: las membresías de demostración empiezan hace un año, para que el historial
      // inventado caiga dentro de su vigencia.
      await db.query(
        `insert into public.membresias (persona_id, centro_id, organizacion_id, rol, desde)
         values (
           $1::uuid,
           (select id from public.centros where codigo = $2),
           $3::uuid,
           $4::text::public.rol_app,
           public.hoy_mx() - 365
         )`,
        [persona.id, centroCodigo, organizacionId ?? null, rol],
      )
    }
    if (persona.mustChangePassword) {
      // La misma función que usa quien administra: guarda además la huella de la contraseña temporal.
      await db.query('select public.exigir_cambio_de_contrasena($1::uuid)', [persona.id])
    }
  }
}

async function construir(
  db: PGlite,
  fuentes: FuentesSql,
  personas: readonly PersonaParaBase[],
  generarDatos: GeneradorDatosDemo,
  hoy: string,
  huella: string,
): Promise<void> {
  await db.exec(fuentes.sustituto)
  for (const { nombre, sql } of fuentes.migraciones) {
    try {
      await db.exec(sql)
    } catch (error) {
      throw new Error(`Falló la migración ${nombre} en la base de demostración: ${(error as Error).message}`, {
        cause: error,
      })
    }
  }
  await db.exec(fuentes.seed)
  await db.exec(fuentes.seedDemo)
  await db.exec(SQL_DEMO_INTERNO)
  await sembrarClientesDemo(db, hoy)
  await insertarPersonas(db, personas)
  await sembrarPortalDemo(db, hoy)
  await sembrarPedidosYProgramasDemo(db, hoy)
  await generarDatos(db, { hoy })
  // La huella va al final: si algo falla a medias, la siguiente vez se reconstruye.
  await db.query(
    `insert into demo_interno.meta (clave, valor) values ('huella', $1), ('construida', now()::text), ('hoy', $2)`,
    [huella, hoy],
  )
}

/**
 * Si la base se construyó (o se puso al día) otro día, vuelve a correr el generador con la fecha
 * de hoy: agrega solo lo que falta (es idempotente) y respeta lo capturado. Regresa true si generó.
 */
export async function ponerDatosAlDia(db: EjecutorSql, generarDatos: GeneradorDatosDemo, hoy: string): Promise<boolean> {
  const res = await db.query<{ valor: string }>(`select valor from demo_interno.meta where clave = 'hoy'`)
  const anterior = res.rows[0]?.valor ?? null
  // Fechas AAAA-MM-DD: se comparan como texto. Si el reloj se atrasa, no se toca nada.
  if (anterior !== null && anterior >= hoy) return false
  // Desde el «hoy» anterior: se completa ese día y se agregan los nuevos, sin rellenar los huecos
  // del historial que ya había (una base vieja sin fecha guardada se pone al día completa).
  await generarDatos(db, anterior === null ? { hoy } : { hoy, desde: anterior })
  await db.query(
    `insert into demo_interno.meta (clave, valor) values ('hoy', $1)
     on conflict (clave) do update set valor = excluded.valor`,
    [hoy],
  )
  return true
}

async function leerHuella(db: PGlite): Promise<string | null> {
  const existe = await db.query<{ existe: boolean }>(
    `select exists (
       select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'demo_interno' and c.relname = 'meta'
     ) as existe`,
  )
  if (!existe.rows[0]?.existe) return null
  const res = await db.query<{ valor: string }>(`select valor from demo_interno.meta where clave = 'huella'`)
  return res.rows[0]?.valor ?? null
}

async function baseVacia(db: PGlite): Promise<boolean> {
  const res = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_catalog.pg_namespace where nspname in ('auth', 'demo_interno')`,
  )
  return (res.rows[0]?.n ?? 0) === 0
}

async function crearPGlite(enMemoria: boolean): Promise<PGlite> {
  const [{ PGlite }, { uuid_ossp }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('@electric-sql/pglite/contrib/uuid_ossp'),
  ])
  // uuid-ossp: 0004 lo usa para comprobar el id determinista de cada tarea (public.id_tarea).
  return PGlite.create(enMemoria ? undefined : DIRECTORIO_BASE_DEMO, { extensions: { uuid_ossp } })
}

/**
 * Borra una base de IndexedDB. Si otra conexión la tiene abierta, IndexedDB avisa «blocked» y deja
 * el borrado en cola hasta que se cierre: aquí se espera a que de verdad termine, con un límite. Si
 * se vence, se rechaza con un mensaje que pide cerrar las otras pestañas (el borrado sigue en cola
 * y termina solo cuando se cierren).
 */
export function borrarIndexedDb(nombre: string, esperaMs = ESPERA_OTRA_PESTANA_MS): Promise<void> {
  return new Promise((resolver, rechazar) => {
    if (typeof indexedDB === 'undefined') return resolver()
    let reloj: ReturnType<typeof setTimeout> | undefined
    const terminar = (error?: Error) => {
      if (reloj !== undefined) clearTimeout(reloj)
      if (error) rechazar(error)
      else resolver()
    }
    try {
      const solicitud = indexedDB.deleteDatabase(nombre)
      solicitud.onsuccess = () => terminar()
      solicitud.onerror = () => terminar(new Error(`No se pudo borrar la base local «${nombre}».`))
      solicitud.onblocked = () => {
        reloj ??= setTimeout(() => terminar(new ErrorDemo(MENSAJE_OTRA_PESTANA, '08006', 503)), esperaMs)
      }
    } catch (error) {
      terminar(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

// -------------------------------------------------------------------------------------------
// Una sola pestaña a la vez
// -------------------------------------------------------------------------------------------

interface CandadoPestanas {
  /** Suelta el candado y deja de escuchar peticiones de otras pestañas. */
  soltar(): void
}

type MensajePestanas = { tipo: 'ceder' }

function avisarOtrasPestanas(mensaje: MensajePestanas): void {
  if (typeof BroadcastChannel === 'undefined') return
  const canal = new BroadcastChannel(NOMBRE_CANAL_PESTANAS)
  canal.postMessage(mensaje)
  canal.close()
}

/**
 * Toma el candado exclusivo entre pestañas. Si otra pestaña lo tiene, le pide que lo suelte y espera
 * hasta ESPERA_OTRA_PESTANA_MS. Mientras se retiene, `alPedirCeder` corre cuando otra pestaña lo pide.
 *
 * SUPUESTO: sin `navigator.locks` (navegadores muy viejos) se sigue sin candado entre pestañas.
 */
export async function tomarCandadoPestanas(alPedirCeder?: () => void): Promise<CandadoPestanas> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!locks) return { soltar: () => undefined }

  const pedir = (opciones: LockOptions) =>
    new Promise<(() => void) | null>((resolver, rechazar) => {
      let soltar: () => void = () => undefined
      const retenido = new Promise<void>((r) => {
        soltar = r
      })
      locks
        .request(NOMBRE_CANDADO_PESTANAS, opciones, async (candado) => {
          if (!candado) {
            resolver(null)
            return
          }
          resolver(soltar)
          await retenido
        })
        .catch(rechazar)
    })

  let soltar = await pedir({ mode: 'exclusive', ifAvailable: true })
  if (!soltar) {
    avisarOtrasPestanas({ tipo: 'ceder' })
    const control = new AbortController()
    const reloj = setTimeout(() => control.abort(), ESPERA_OTRA_PESTANA_MS)
    try {
      soltar = await pedir({ mode: 'exclusive', signal: control.signal })
    } catch (error) {
      if (control.signal.aborted) throw new ErrorDemo(MENSAJE_OTRA_PESTANA, '08006', 503)
      throw error
    } finally {
      clearTimeout(reloj)
    }
  }

  let canal: BroadcastChannel | null = null
  if (alPedirCeder && typeof BroadcastChannel !== 'undefined') {
    canal = new BroadcastChannel(NOMBRE_CANAL_PESTANAS)
    canal.onmessage = (evento: MessageEvent<MensajePestanas>) => {
      if (evento.data?.tipo === 'ceder') alPedirCeder()
    }
  }
  const liberar = soltar ?? (() => undefined)
  let suelto = false
  return {
    soltar: () => {
      if (suelto) return
      suelto = true
      canal?.close()
      liberar()
    },
  }
}

function esPrueba(): boolean {
  return import.meta.env.MODE === 'test' || typeof indexedDB === 'undefined'
}

async function fijarSesion(tx: Transaction, contexto: ContextoSql): Promise<void> {
  if (contexto.rol === 'superusuario') return
  const sub = typeof contexto.claims.sub === 'string' ? contexto.claims.sub : ''
  await tx.query(
    `select set_config('request.jwt.claims', $1, true),
            set_config('request.jwt.claim.sub', $2, true),
            set_config('request.jwt.claim.role', $3, true)`,
    [JSON.stringify(contexto.claims), sub, contexto.rol],
  )
  // El rol es uno de tres literales fijos (tipo RolSql): no viene de afuera.
  await tx.exec(`set local role ${contexto.rol}`)
}

/** Abre (y si hace falta, construye) una base de demostración nueva. Usa obtenerBaseDemo() en la app. */
export async function abrirBaseDemo(opciones: OpcionesBaseDemo = {}): Promise<BaseDemo> {
  const enMemoria = opciones.enMemoria ?? esPrueba()
  const [fuentes, personas, generarDatos] = await Promise.all([
    cargarFuentesSql(),
    opciones.personas ? Promise.resolve(opciones.personas) : cargarPersonas(),
    opciones.generarDatos ? Promise.resolve(opciones.generarDatos) : cargarGenerador(),
  ])
  const huella = calcularHuella([
    String(VERSION_CONSTRUCCION),
    fuentes.sustituto,
    ...fuentes.migraciones.flatMap((m) => [m.nombre, m.sql]),
    fuentes.seed,
    fuentes.seedDemo,
    JSON.stringify(personas),
    HUELLA_GENERADOR,
    generarDatos.toString(),
  ])

  const hoy = opciones.hoy ?? fechaHoyMexico()

  // En memoria cada base es independiente: no hace falta candado entre pestañas.
  const pestanas = enMemoria ? null : await tomarCandadoPestanas(opciones.alPedirCeder)
  let db: PGlite | null = null
  try {
    db = await crearPGlite(enMemoria)
    if ((await leerHuella(db)) !== huella) {
      if (!(await baseVacia(db))) {
        // Cambiaron las migraciones (o la base quedó a medias): se borra y se crea desde cero.
        const vieja = db
        db = null
        await vieja.close()
        for (const nombre of NOMBRES_INDEXEDDB) await borrarIndexedDb(nombre)
        db = await crearPGlite(enMemoria)
      }
      await construir(db, fuentes, personas, generarDatos, hoy, huella)
    } else {
      await ponerDatosAlDia(db, generarDatos, hoy)
    }
  } catch (error) {
    // Que no quede una conexión huérfana que bloquee el siguiente intento (ni el candado tomado).
    if (db) await db.close().catch(() => undefined)
    pestanas?.soltar()
    throw error
  }

  const candado = new Candado()
  const abierta = db
  let cerrada = false
  return {
    db: abierta,
    transaccion: (contexto, fn) =>
      candado.conCandado(() => {
        if (cerrada) return Promise.reject(new ErrorDemo(MENSAJE_CEDIDA, '08006', 503))
        return abierta.transaction(async (tx) => {
          await fijarSesion(tx, contexto)
          return fn(tx)
        })
      }),
    cerrar: () =>
      candado.conCandado(async () => {
        if (cerrada) return
        cerrada = true
        try {
          await abierta.close()
        } finally {
          pestanas?.soltar()
        }
      }),
  }
}

// -------------------------------------------------------------------------------------------
// Base única de la app y reinicio
// -------------------------------------------------------------------------------------------

let promesaBase: Promise<BaseDemo> | null = null
/** Esta pestaña cedió la base a otra: no la vuelve a abrir hasta que se recargue. */
let cedida = false
const alReiniciar = new Set<() => void>()

/** Otra pestaña pidió la base: se cierra aquí (suelta el candado) y se avisa a la pantalla. */
async function cederBase(): Promise<void> {
  const anterior = promesaBase
  if (!anterior || cedida) return
  cedida = true
  promesaBase = null
  try {
    await (await anterior).cerrar()
  } catch {
    // Si no llegó a abrir, abrirBaseDemo ya soltó el candado.
  }
  try {
    globalThis.dispatchEvent?.(new Event(EVENTO_DEMO_CEDIDA))
  } catch {
    // Sin eventos (entorno sin DOM): no hay pantalla que avisar.
  }
}

/** La base de demostración de la app (una sola por pestaña, y una sola pestaña a la vez). */
export function obtenerBaseDemo(): Promise<BaseDemo> {
  if (cedida) return Promise.reject(new ErrorDemo(MENSAJE_CEDIDA, '08006', 503))
  if (!promesaBase) {
    promesaBase = abrirBaseDemo({ alPedirCeder: () => void cederBase() }).catch((error: unknown) => {
      // Que el siguiente intento vuelva a probar.
      promesaBase = null
      throw error
    })
  }
  return promesaBase
}

/** Avisa cuando se reinicia la demostración (authDemo lo usa para cerrar la sesión). Regresa cómo dejar de oír. */
export function alReiniciarDemo(oyente: () => void): () => void {
  alReiniciar.add(oyente)
  return () => alReiniciar.delete(oyente)
}

/**
 * Borra la base de demostración de IndexedDB y la sesión de demostración. La siguiente consulta
 * la vuelve a crear desde cero con los datos inventados.
 */
export async function reiniciarDemo(): Promise<void> {
  const anterior = promesaBase
  promesaBase = null
  if (anterior) {
    try {
      await (await anterior).cerrar()
    } catch {
      // Si no abrió, no hay nada que cerrar.
    }
  }
  // Que ninguna otra pestaña tenga la base abierta mientras se borra (si no, el borrado se bloquea).
  const pestanas = esPrueba() ? null : await tomarCandadoPestanas()
  try {
    for (const nombre of NOMBRES_INDEXEDDB) await borrarIndexedDb(nombre)
  } finally {
    pestanas?.soltar()
  }
  cedida = false
  try {
    globalThis.localStorage?.removeItem(CLAVE_SESION_DEMO)
  } catch {
    // Almacenamiento bloqueado: no hay sesión que borrar.
  }
  for (const oyente of alReiniciar) {
    try {
      oyente()
    } catch {
      // Un oyente con error no detiene el reinicio.
    }
  }
}
