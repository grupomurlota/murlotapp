/**
 * Harness de pruebas de permisos por fila (RLS) con PGlite.
 *
 * Arranca PostgreSQL en memoria, crea un SUSTITUTO MÍNIMO de lo que Supabase ya
 * trae (roles anon/authenticated/service_role, esquema auth con auth.users,
 * auth.uid(), auth.jwt() y auth.role(), esquema storage con buckets y objects,
 * esquema extensions con uuid-ossp disponible, y los permisos por omisión que Supabase da en el esquema public), aplica TODAS
 * las migraciones de supabase/migrations en orden (incluida 0005_plantillas_fase1.sql
 * cuando exista) y luego supabase/seed/seed.sql. Con { demo: true } carga además
 * supabase/seed/demo.sql (áreas y parvadas inventadas).
 *
 * El sustituto es solo de pruebas: las migraciones nunca crean el esquema auth.
 *
 * Uso típico (en un archivo con `// @vitest-environment node`):
 *
 *   const base = await crearBaseDePrueba()
 *   const uid = await base.crearUsuarioDePrueba('ana@ejemplo.test', 'campo', 'VER')
 *   const filas = await base.comoUsuario(uid, (tx) => tx.query('select * from public.centros'))
 *
 * Reutilizable por los bloques siguientes: basta con agregar migraciones.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'

export type RolApp =
  | 'direccion'
  | 'mvz'
  | 'responsable_centro'
  | 'campo'
  | 'logistica'
  | 'compras'
  | 'comercial'
  | 'administracion'
  | 'formacion'
  | 'cliente_admin'
  | 'cliente_usuario'
  | 'agente'
  | 'admin_app'

export type CodigoCentro = 'CDMX' | 'VER' | 'VCZ' | 'TET' | 'COL'

export interface OpcionesUsuarioDePrueba {
  nombre?: string
  /** Para roles de cliente: organización de la membresía. */
  organizacionId?: string
  /** Contenido de auth.users.raw_app_meta_data (por ejemplo must_change_password). */
  appMetadata?: Record<string, unknown>
  /** false para probar personas desactivadas. */
  activa?: boolean
  /** Fechas de la membresía (AAAA-MM-DD). */
  desde?: string
  hasta?: string | null
}

export interface BaseDePrueba {
  /** Conexión directa como superusuario (postgres): sin RLS. Úsala solo para preparar y verificar. */
  db: PGlite
  /** Ejecuta fn dentro de una transacción como el usuario uid (rol authenticated + claims del JWT). */
  comoUsuario<T>(uid: string, fn: (tx: Transaction) => Promise<T>, appMetadata?: Record<string, unknown>): Promise<T>
  /** Ejecuta fn dentro de una transacción como visitante sin sesión (rol anon). */
  comoAnon<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>
  /** Ejecuta fn como la llave de servicio (service_role, se salta RLS como en Supabase). */
  comoServicio<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>
  /** Crea auth.users + personas + membresias como superusuario y regresa el id. Correo obligatorio @ejemplo.test. */
  crearUsuarioDePrueba(
    email: string,
    rol: RolApp,
    centroCodigo: CodigoCentro | null,
    opciones?: OpcionesUsuarioDePrueba,
  ): Promise<string>
  /** Agrega otra membresía a una persona existente (como superusuario). Regresa el id de la membresía. */
  agregarMembresia(
    personaId: string,
    rol: RolApp,
    centroCodigo: CodigoCentro | null,
    opciones?: Pick<OpcionesUsuarioDePrueba, 'organizacionId' | 'desde' | 'hasta'>,
  ): Promise<string>
  /** id del centro con ese código (del seed). */
  idCentro(codigo: CodigoCentro): Promise<string>
  cerrar(): Promise<void>
}

const RAIZ_SUPABASE = fileURLToPath(new URL('../', import.meta.url))
const DIR_MIGRACIONES = `${RAIZ_SUPABASE}migrations/`
const ARCHIVO_SEED = `${RAIZ_SUPABASE}seed/seed.sql`
const ARCHIVO_DEMO = `${RAIZ_SUPABASE}seed/demo.sql`

/**
 * Sustituto mínimo de Supabase. Imita también los permisos por omisión que
 * Supabase da en el esquema public a anon y authenticated: así, si una
 * migración olvida quitar permisos, las pruebas lo detectan.
 */
export const SUSTITUTO_SUPABASE = /* sql */ `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
grant all on auth.users to service_role;

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create function auth.role() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

grant execute on function auth.uid(), auth.role(), auth.jwt() to anon, authenticated, service_role;

-- Supabase instala las extensiones (uuid-ossp, pgcrypto, ...) en el esquema extensions.
create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;

create table storage.buckets (
  id text primary key,
  name text not null unique,
  owner uuid,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid default auth.uid(),
  metadata jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
create function storage.filename(name text) returns text language sql immutable as $$
  select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
$$;
`

/** Lista las migraciones en orden (0001_..., 0002_..., ...). */
export function listarMigraciones(): string[] {
  return readdirSync(DIR_MIGRACIONES)
    .filter((archivo) => archivo.endsWith('.sql'))
    .sort()
}

export interface OpcionesBaseDePrueba {
  /** Aplicar supabase/seed/seed.sql (por omisión, sí). */
  seed?: boolean
  /** Aplicar también supabase/seed/demo.sql después del seed (por omisión, no). Requiere el seed. */
  demo?: boolean
  /** SQL extra que se aplica después del seed (por ejemplo, para pruebas que quitan una política). */
  sqlExtra?: string
}

async function fijarSesion(tx: Transaction, rol: 'authenticated' | 'anon' | 'service_role', claims: Record<string, unknown>) {
  await tx.query(
    `select set_config('request.jwt.claims', $1, true),
            set_config('request.jwt.claim.sub', $2, true),
            set_config('request.jwt.claim.role', $3, true)`,
    [JSON.stringify(claims), typeof claims.sub === 'string' ? claims.sub : '', rol],
  )
  // El nombre del rol es uno de tres literales fijos: no viene de afuera.
  await tx.exec(`set local role ${rol}`)
}

export async function crearBaseDePrueba(opciones: OpcionesBaseDePrueba = {}): Promise<BaseDePrueba> {
  // uuid-ossp: 0004 lo usa para comprobar el id determinista de cada tarea (public.id_tarea).
  const db = await PGlite.create({ extensions: { uuid_ossp } })
  await db.exec(SUSTITUTO_SUPABASE)

  for (const archivo of listarMigraciones()) {
    const sql = readFileSync(`${DIR_MIGRACIONES}${archivo}`, 'utf8')
    try {
      await db.exec(sql)
    } catch (error) {
      throw new Error(`Falló la migración ${archivo}: ${(error as Error).message}`, { cause: error })
    }
  }

  if (opciones.seed !== false) {
    await db.exec(readFileSync(ARCHIVO_SEED, 'utf8'))
  }
  if (opciones.demo) {
    await db.exec(readFileSync(ARCHIVO_DEMO, 'utf8'))
  }
  if (opciones.sqlExtra) {
    await db.exec(opciones.sqlExtra)
  }

  const idCentro = async (codigo: CodigoCentro): Promise<string> => {
    const res = await db.query<{ id: string }>('select id from public.centros where codigo = $1', [codigo])
    const fila = res.rows[0]
    if (!fila) throw new Error(`No existe el centro ${codigo}`)
    return fila.id
  }

  const agregarMembresia: BaseDePrueba['agregarMembresia'] = async (personaId, rol, centroCodigo, extra = {}) => {
    const centroId = centroCodigo ? await idCentro(centroCodigo) : null
    const res = await db.query<{ id: string }>(
      `insert into public.membresias (persona_id, centro_id, organizacion_id, rol, desde, hasta)
       values ($1, $2, $3, $4::public.rol_app, coalesce($5::date, public.hoy_mx()), $6::date)
       returning id`,
      [personaId, centroId, extra.organizacionId ?? null, rol, extra.desde ?? null, extra.hasta ?? null],
    )
    const fila = res.rows[0]
    if (!fila) throw new Error('No se creó la membresía')
    return fila.id
  }

  const crearUsuarioDePrueba: BaseDePrueba['crearUsuarioDePrueba'] = async (email, rol, centroCodigo, extra = {}) => {
    if (!email.endsWith('@ejemplo.test')) {
      throw new Error(`Los usuarios de prueba usan correos @ejemplo.test (recibí ${email})`)
    }
    const usuario = await db.query<{ id: string }>(
      `insert into auth.users (email, raw_app_meta_data) values ($1, $2::jsonb) returning id`,
      [email, JSON.stringify(extra.appMetadata ?? {})],
    )
    const uid = usuario.rows[0]?.id
    if (!uid) throw new Error('No se creó el usuario de prueba')
    await db.query(`insert into public.personas (id, nombre, correo, activa) values ($1, $2, $3, $4)`, [
      uid,
      extra.nombre ?? email.split('@')[0],
      email,
      extra.activa ?? true,
    ])
    await agregarMembresia(uid, rol, centroCodigo, extra)
    return uid
  }

  return {
    db,
    comoUsuario: (uid, fn, appMetadata = {}) =>
      db.transaction(async (tx) => {
        await fijarSesion(tx, 'authenticated', { sub: uid, role: 'authenticated', app_metadata: appMetadata })
        return fn(tx)
      }),
    comoAnon: (fn) =>
      db.transaction(async (tx) => {
        await fijarSesion(tx, 'anon', { role: 'anon' })
        return fn(tx)
      }),
    comoServicio: (fn) =>
      db.transaction(async (tx) => {
        await fijarSesion(tx, 'service_role', { role: 'service_role' })
        return fn(tx)
      }),
    crearUsuarioDePrueba,
    agregarMembresia,
    idCentro,
    cerrar: () => db.close(),
  }
}
