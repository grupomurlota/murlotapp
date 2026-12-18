-- =============================================================================
-- MurlotApp · 0001_base.sql
-- Identidad y acceso: organizaciones, personas, centros, membresías, dispositivos
-- y auditoría. Funciones auxiliares de permisos, disparadores comunes y
-- permisos por fila (RLS) en todas las tablas.
--
-- Requisitos: RF-ACC-02, RF-ACC-03, RF-ACC-05, RF-ACC-06, RF-ACC-07.
-- Contrato: docs/TECNICO-PILOTO.md sección 3.
--
-- Funciona igual en Supabase (PostgreSQL 15/17) y en PGlite (pruebas).
-- No crea el esquema auth: Supabase ya lo trae (en pruebas lo simula el harness).
--
-- Extensiones: ninguna. gen_random_uuid() es parte de PostgreSQL desde la 13,
-- así que no hace falta pgcrypto ni uuid-ossp.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------

create type public.rol_app as enum (
  'direccion',
  'mvz',
  'responsable_centro',
  'campo',
  'logistica',
  'compras',
  'comercial',
  'administracion',
  'formacion',
  'cliente_admin',
  'cliente_usuario',
  'agente',
  'admin_app'
);

comment on type public.rol_app is
  'Roles de la app. Roles de red (membresía sin centro = toda la red): direccion, mvz, compras, comercial, administracion, admin_app.';

-- «Hoy» en México. El servidor de Supabase corre en UTC: current_date cambia
-- de día a las 18:00 de México. Toda vigencia y toda fecha por omisión usan
-- esta función, igual que la app (src/lib/supabase/tipos.ts, fechaHoyMexico).
-- SUPUESTO: los dos centros del piloto usan la hora del centro de México
-- (America/Mexico_City). Si un centro usa otra zona, se usará centros.zona_horaria.
create or replace function public.hoy_mx()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Mexico_City')::date;
$$;

comment on function public.hoy_mx() is 'Fecha de hoy en la Ciudad de México (no la del servidor, que está en UTC).';

-- -----------------------------------------------------------------------------
-- 2. Tablas
-- -----------------------------------------------------------------------------

create table public.organizaciones (
  id                  uuid primary key default gen_random_uuid(),
  nombre              text not null check (length(trim(nombre)) > 0),
  tipo                text not null check (tipo in ('murlota', 'productor', 'empresa', 'gobierno', 'fundacion', 'socio_ciidenna')),
  rfc                 text,
  municipio           text,
  estado              text,
  contacto_principal  text,
  activa              boolean not null default true,
  creado_en           timestamptz not null default now(),
  creado_por          uuid default auth.uid(),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     uuid,
  archivado_en        timestamptz
);

comment on table public.organizaciones is 'Grupo Murlota y cada cliente o aliado (docs/04 §1).';

create table public.personas (
  -- La persona usa el mismo UUID que su cuenta de acceso (auth.users).
  id                            uuid primary key references auth.users (id) on delete restrict,
  nombre                        text not null check (length(trim(nombre)) > 0),
  celular                       text,
  correo                        text,
  idioma                        text not null default 'es-MX',
  preferencias_aviso            jsonb not null default '{}'::jsonb,
  activa                        boolean not null default true,
  aviso_privacidad_aceptado_en  timestamptz,
  creado_en                     timestamptz not null default now(),
  creado_por                    uuid default auth.uid(),
  actualizado_en                timestamptz not null default now(),
  actualizado_por               uuid
);

comment on table public.personas is
  'Perfil de cada usuario. Nunca se borra a una persona: se desactiva (activa = false, RF-ACC-05).';

create unique index personas_correo_unico on public.personas (lower(correo)) where correo is not null;

create table public.centros (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique check (codigo in ('CDMX', 'VER', 'VCZ', 'TET', 'COL')),
  nombre          text not null check (length(trim(nombre)) > 0),
  estado          text,
  municipio       text,
  socio_id        uuid references public.organizaciones (id) on delete restrict,
  responsable_id  uuid references public.personas (id) on delete restrict,
  zona_horaria    text not null default 'America/Mexico_City',
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid,
  archivado_en    timestamptz
);

comment on table public.centros is 'Los CIIDENNA (docs/04 §2).';

create table public.membresias (
  id               uuid primary key default gen_random_uuid(),
  persona_id       uuid not null references public.personas (id) on delete restrict,
  centro_id        uuid references public.centros (id) on delete restrict,
  organizacion_id  uuid references public.organizaciones (id) on delete restrict,
  rol              public.rol_app not null,
  desde            date not null default public.hoy_mx(),
  hasta            date,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint membresias_fechas check (hasta is null or hasta >= desde),
  -- Los roles de red pueden ir sin centro (= toda la red). Los roles de cliente
  -- van ligados a su organización. El resto de los roles internos llevan centro.
  -- SUPUESTO: 'agente' no es rol de red en docs/TECNICO-PILOTO.md, así que por
  -- ahora también lleva centro; no se usa en el piloto.
  constraint membresias_ambito check (
    case
      when rol in ('cliente_admin', 'cliente_usuario') then organizacion_id is not null
      when rol in ('direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app') then true
      else centro_id is not null
    end
  )
);

comment on table public.membresias is
  'Rol de cada persona en un centro, en una organización o en toda la red (centro_id nulo). Vigente si desde <= hoy y (hasta nulo o >= hoy).';

create index membresias_persona_idx on public.membresias (persona_id);
create index membresias_centro_idx on public.membresias (centro_id);
create index membresias_organizacion_idx on public.membresias (organizacion_id);

create table public.dispositivos (
  id               uuid primary key default gen_random_uuid(),
  persona_id       uuid not null references public.personas (id) on delete restrict,
  nombre           text not null,
  ultima_conexion  timestamptz,
  -- Cerrar a distancia (RF-ACC-06): el administrador marca la fecha. La sesión
  -- real se revoca en Supabase Auth (bloque 4); esta tabla es informativa.
  revocado_en      timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.dispositivos is 'Celulares con sesión abierta (docs/04 §1).';

create index dispositivos_persona_idx on public.dispositivos (persona_id);

create table public.auditoria (
  id           uuid primary key default gen_random_uuid(),
  tabla        text not null,
  registro_id  text,
  accion       text not null check (accion in ('insert', 'update', 'delete')),
  persona_id   uuid,
  dispositivo  text,
  antes        jsonb,
  despues      jsonb,
  fecha        timestamptz not null default now()
);

comment on table public.auditoria is
  'Registro de cambios (RF-ACC-07). Solo la llena el disparador public.auditar(); solo la leen direccion y admin_app.';

create index auditoria_tabla_registro_idx on public.auditoria (tabla, registro_id);
create index auditoria_fecha_idx on public.auditoria (fecha);

-- -----------------------------------------------------------------------------
-- 3. Disparadores comunes
-- -----------------------------------------------------------------------------

-- Fija creado_en/creado_por al insertar y actualizado_en/actualizado_por al
-- editar. Impide que el cliente falsee quién creó un registro (las políticas de
-- finanzas dependen de creado_por).
create or replace function public.fijar_columnas_comunes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.creado_en := now();
    -- Desde la app siempre es quien envía. Desde el SQL Editor (sin sesión)
    -- se respeta lo que venga.
    new.creado_por := coalesce(auth.uid(), new.creado_por);
    new.actualizado_en := new.creado_en;
    new.actualizado_por := new.creado_por;
  else
    new.creado_en := old.creado_en;
    new.creado_por := old.creado_por;
    new.actualizado_en := now();
    new.actualizado_por := coalesce(auth.uid(), new.actualizado_por);
  end if;
  return new;
end;
$$;

-- Disparador genérico de auditoría. Guarda tabla, registro, acción, persona,
-- dispositivo (encabezado x-dispositivo que manda la app), antes y después.
-- security definer: nadie tiene permiso de insertar en auditoria directamente.
create or replace function public.auditar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
  v_despues jsonb;
  v_dispositivo text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_antes := to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_despues := to_jsonb(new);
  end if;

  -- SUPUESTO: la app manda el identificador del celular en el encabezado
  -- x-dispositivo; PostgREST lo expone en request.headers.
  begin
    v_dispositivo := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-dispositivo';
  exception when others then
    v_dispositivo := null;
  end;

  insert into public.auditoria (tabla, registro_id, accion, persona_id, dispositivo, antes, despues)
  values (
    tg_table_schema || '.' || tg_table_name,
    coalesce(v_despues ->> 'id', v_antes ->> 'id'),
    lower(tg_op),
    auth.uid(),
    v_dispositivo,
    v_antes,
    v_despues
  );
  return null;
end;
$$;

create trigger organizaciones_columnas_comunes before insert or update on public.organizaciones
  for each row execute function public.fijar_columnas_comunes();
create trigger personas_columnas_comunes before insert or update on public.personas
  for each row execute function public.fijar_columnas_comunes();
create trigger centros_columnas_comunes before insert or update on public.centros
  for each row execute function public.fijar_columnas_comunes();
create trigger membresias_columnas_comunes before insert or update on public.membresias
  for each row execute function public.fijar_columnas_comunes();
create trigger dispositivos_columnas_comunes before insert or update on public.dispositivos
  for each row execute function public.fijar_columnas_comunes();

create trigger organizaciones_auditar after insert or update or delete on public.organizaciones
  for each row execute function public.auditar();
create trigger personas_auditar after insert or update or delete on public.personas
  for each row execute function public.auditar();
create trigger centros_auditar after insert or update or delete on public.centros
  for each row execute function public.auditar();
create trigger membresias_auditar after insert or update or delete on public.membresias
  for each row execute function public.auditar();
-- SUPUESTO: en dispositivos no se audita cada ultima_conexion (sería ruido);
-- sí altas, bajas y cierres a distancia.
create trigger dispositivos_auditar after insert or delete or update of persona_id, nombre, revocado_en
  on public.dispositivos
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 4. Funciones auxiliares de permisos
--    security definer + search_path vacío: leen membresias sin pasar por su RLS
--    (evita recursión) y no se dejan engañar por objetos con el mismo nombre.
--    Una persona desactivada (activa = false) pierde todos sus permisos.
-- -----------------------------------------------------------------------------

create or replace function public.es_rol_de_red(rol public.rol_app)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select rol = any (array['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[]);
$$;

create or replace function public.mi_persona_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.personas p
  where p.id = (select auth.uid())
    and p.activa;
$$;

create or replace function public.tengo_rol(roles public.rol_app[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.personas p on p.id = m.persona_id
    where m.persona_id = (select auth.uid())
      and p.activa
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.rol = any (roles)
  );
$$;

create or replace function public.es_admin_app()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol(array['admin_app']::public.rol_app[]);
$$;

-- ¿Tiene alguno de esos roles como rol de red (membresía sin centro)?
create or replace function public.tengo_rol_de_red(roles public.rol_app[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.personas p on p.id = m.persona_id
    where m.persona_id = (select auth.uid())
      and p.activa
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.centro_id is null
      and public.es_rol_de_red(m.rol)
      and m.rol = any (roles)
  );
$$;

-- ¿Ve toda la red? (cualquier rol de red sin centro)
create or replace function public.veo_toda_la_red()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol_de_red(array['direccion', 'mvz', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[]);
$$;

create or replace function public.puedo_ver_centro(centro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.personas p on p.id = m.persona_id
    where m.persona_id = (select auth.uid())
      and p.activa
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and (m.centro_id = centro or (m.centro_id is null and public.es_rol_de_red(m.rol)))
  );
$$;

create or replace function public.tengo_rol_en_centro(centro uuid, roles public.rol_app[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.personas p on p.id = m.persona_id
    where m.persona_id = (select auth.uid())
      and p.activa
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.rol = any (roles)
      and (m.centro_id = centro or (m.centro_id is null and public.es_rol_de_red(m.rol)))
  );
$$;

-- Personal interno = cualquier rol que no sea de cliente ni agente.
create or replace function public.es_personal_interno()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol(array[
    'direccion', 'mvz', 'responsable_centro', 'campo', 'logistica', 'compras',
    'comercial', 'administracion', 'formacion', 'admin_app'
  ]::public.rol_app[]);
$$;

create or replace function public.pertenezco_a_organizacion(organizacion uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.personas p on p.id = m.persona_id
    where m.persona_id = (select auth.uid())
      and p.activa
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.organizacion_id = organizacion
  );
$$;

-- ¿Puedo ver a esa persona? Sí si soy yo, si veo toda la red o si la persona
-- tiene membresía vigente en un centro que yo puedo ver (compartimos centro).
create or replace function public.puedo_ver_persona(persona uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select persona = (select auth.uid())
    or public.veo_toda_la_red()
    or exists (
      select 1
      from public.membresias m
      where m.persona_id = persona
        and m.centro_id is not null
        and m.desde <= public.hoy_mx()
        and (m.hasta is null or m.hasta >= public.hoy_mx())
        and public.puedo_ver_centro(m.centro_id)
    );
$$;

-- ¿Puedo crear, editar o quitar una membresía de esa persona con ese rol?
--   - Solo admin_app administra membresías.
--   - Nadie administra las suyas (no se sube de rol ni se da otro centro).
--   - Los roles que ven montos (direccion y administracion: caja chica y
--     auditoría de finanzas) solo los asigna quien además es direccion de red.
--     Así admin_app no puede darse acceso a la caja chica por la puerta de atrás.
create or replace function public.puedo_administrar_membresia(persona uuid, rol public.rol_app)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_admin_app()
    and persona is distinct from (select auth.uid())
    and (
      rol not in ('direccion', 'administracion')
      or public.tengo_rol_de_red(array['direccion']::public.rol_app[])
    );
$$;

-- -----------------------------------------------------------------------------
-- 5. Permisos por fila (RLS). Sin políticas para anon. Sin políticas permisivas.
-- -----------------------------------------------------------------------------

alter table public.organizaciones enable row level security;
alter table public.personas enable row level security;
alter table public.centros enable row level security;
alter table public.membresias enable row level security;
alter table public.dispositivos enable row level security;
alter table public.auditoria enable row level security;

-- organizaciones -------------------------------------------------------------
-- SUPUESTO: los roles de red ven todas las organizaciones (Mando necesita ver
-- socios y clientes); el resto del personal interno ve solo las de tipo
-- 'murlota'; cada quien ve las organizaciones de las que es miembro.
create policy organizaciones_ver on public.organizaciones
  for select to authenticated
  using (
    public.es_admin_app()
    or public.veo_toda_la_red()
    or (tipo = 'murlota' and public.es_personal_interno())
    or public.pertenezco_a_organizacion(id)
  );

create policy organizaciones_crear on public.organizaciones
  for insert to authenticated
  with check (public.es_admin_app());

create policy organizaciones_editar on public.organizaciones
  for update to authenticated
  using (public.es_admin_app())
  with check (public.es_admin_app());

-- personas -------------------------------------------------------------------
-- SUPUESTO: una persona desactivada sigue viendo SOLO su propia fila (nombre,
-- correo, activa = false) para que la app le diga «Tu cuenta está desactivada»
-- en lugar de «aún no está lista». No ve nada más: todo lo demás pasa por
-- mi_persona_id() o por las funciones que revisan personas.activa.
create policy personas_ver on public.personas
  for select to authenticated
  using (id = (select auth.uid()) or public.puedo_ver_persona(id) or public.es_admin_app());

-- Solo admin_app da de alta y edita personas.
-- SUPUESTO: la aceptación del aviso de privacidad y la edición del propio
-- celular se harán con una RPC propia cuando exista esa pantalla.
create policy personas_crear on public.personas
  for insert to authenticated
  with check (public.es_admin_app());

create policy personas_editar on public.personas
  for update to authenticated
  using (public.es_admin_app())
  with check (public.es_admin_app());

-- centros --------------------------------------------------------------------
create policy centros_ver on public.centros
  for select to authenticated
  using (public.puedo_ver_centro(id) or public.es_admin_app());

create policy centros_crear on public.centros
  for insert to authenticated
  with check (public.es_admin_app() or public.tengo_rol_de_red(array['direccion']::public.rol_app[]));

create policy centros_editar on public.centros
  for update to authenticated
  using (public.es_admin_app() or public.tengo_rol_de_red(array['direccion']::public.rol_app[]))
  with check (public.es_admin_app() or public.tengo_rol_de_red(array['direccion']::public.rol_app[]));

-- membresias -----------------------------------------------------------------
-- Cada quien ve las suyas; el responsable ve las de su centro (matriz docs/02:
-- "Usuarios y permisos: V (propio)"); los roles de red ven todas.
-- «Lo propio» usa mi_persona_id(): una persona desactivada ya no lo ve.
create policy membresias_ver on public.membresias
  for select to authenticated
  using (
    persona_id = public.mi_persona_id()
    or public.es_admin_app()
    or public.veo_toda_la_red()
    or (centro_id is not null and public.puedo_ver_centro(centro_id))
  );

-- Solo admin_app asigna, cambia o quita roles; nunca los suyos, y los roles
-- con montos (direccion, administracion) solo si además es direccion de red.
-- Ver public.puedo_administrar_membresia().
create policy membresias_crear on public.membresias
  for insert to authenticated
  with check (public.puedo_administrar_membresia(persona_id, rol));

create policy membresias_editar on public.membresias
  for update to authenticated
  using (public.puedo_administrar_membresia(persona_id, rol))
  with check (public.puedo_administrar_membresia(persona_id, rol));

create policy membresias_borrar on public.membresias
  for delete to authenticated
  using (public.puedo_administrar_membresia(persona_id, rol));

-- dispositivos ---------------------------------------------------------------
create policy dispositivos_ver on public.dispositivos
  for select to authenticated
  using (persona_id = public.mi_persona_id() or public.es_admin_app());

create policy dispositivos_crear on public.dispositivos
  for insert to authenticated
  with check (persona_id = public.mi_persona_id());

create policy dispositivos_editar on public.dispositivos
  for update to authenticated
  using (persona_id = public.mi_persona_id() or public.es_admin_app())
  with check (persona_id = public.mi_persona_id() or public.es_admin_app());

-- auditoria ------------------------------------------------------------------
-- Solo direccion DE RED y admin_app leen. Una direccion ligada a un solo centro
-- no lee la auditoría (vería montos de caja chica de otros centros).
-- admin_app no ve los cambios de finanzas (los montos solo los ven direccion
-- y administracion, CLAUDE.md regla 1).
-- Nadie inserta, edita ni borra: no hay políticas ni permisos para eso.
create policy auditoria_ver on public.auditoria
  for select to authenticated
  using (
    public.tengo_rol_de_red(array['direccion']::public.rol_app[])
    or (public.es_admin_app() and tabla not like 'finanzas.%')
  );

-- -----------------------------------------------------------------------------
-- 6. Permisos de tabla (GRANT). Supabase da todo a anon y authenticated por
--    defecto en el esquema public: aquí se quita y se da solo lo necesario.
-- -----------------------------------------------------------------------------

revoke all on table
  public.organizaciones, public.personas, public.centros,
  public.membresias, public.dispositivos, public.auditoria
from public, anon, authenticated;

grant select, insert, update on public.organizaciones to authenticated;
grant select, insert, update on public.personas to authenticated;
grant select, insert, update on public.centros to authenticated;
grant select, insert, update, delete on public.membresias to authenticated;
grant select, insert, update on public.dispositivos to authenticated;
grant select on public.auditoria to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Permisos de funciones. Por defecto PostgreSQL (y Supabase) dejan ejecutar
--    a todos: se quita a public/anon y se da solo a authenticated.
-- -----------------------------------------------------------------------------

revoke all on function public.es_rol_de_red(public.rol_app) from public, anon;
revoke all on function public.mi_persona_id() from public, anon;
revoke all on function public.tengo_rol(public.rol_app[]) from public, anon;
revoke all on function public.es_admin_app() from public, anon;
revoke all on function public.tengo_rol_de_red(public.rol_app[]) from public, anon;
revoke all on function public.veo_toda_la_red() from public, anon;
revoke all on function public.puedo_ver_centro(uuid) from public, anon;
revoke all on function public.tengo_rol_en_centro(uuid, public.rol_app[]) from public, anon;
revoke all on function public.es_personal_interno() from public, anon;
revoke all on function public.pertenezco_a_organizacion(uuid) from public, anon;
revoke all on function public.puedo_ver_persona(uuid) from public, anon;
revoke all on function public.puedo_administrar_membresia(uuid, public.rol_app) from public, anon;
revoke all on function public.hoy_mx() from public, anon;

grant execute on function public.hoy_mx() to authenticated, service_role;
grant execute on function public.puedo_administrar_membresia(uuid, public.rol_app) to authenticated;
grant execute on function public.es_rol_de_red(public.rol_app) to authenticated;
grant execute on function public.mi_persona_id() to authenticated;
grant execute on function public.tengo_rol(public.rol_app[]) to authenticated;
grant execute on function public.es_admin_app() to authenticated;
grant execute on function public.tengo_rol_de_red(public.rol_app[]) to authenticated;
grant execute on function public.veo_toda_la_red() to authenticated;
grant execute on function public.puedo_ver_centro(uuid) to authenticated;
grant execute on function public.tengo_rol_en_centro(uuid, public.rol_app[]) to authenticated;
grant execute on function public.es_personal_interno() to authenticated;
grant execute on function public.pertenezco_a_organizacion(uuid) to authenticated;
grant execute on function public.puedo_ver_persona(uuid) to authenticated;

-- Las funciones de disparador no se llaman directamente.
revoke all on function public.fijar_columnas_comunes() from public, anon, authenticated;
revoke all on function public.auditar() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Permisos por omisión. Las tablas, secuencias y funciones que se creen
--    después ya no nacen con permisos para anon (en el piloto no hay nada
--    público). Cada migración sigue dando sus permisos explícitos (revoke a
--    public y anon, grant a authenticated) y activando RLS; esto es una red de
--    seguridad extra por si a alguna se le olvida.
--
--    Ojo: PostgreSQL da EXECUTE a PUBLIC (y por lo tanto a anon) en TODA
--    función nueva por su comportamiento interno, no por los permisos por
--    omisión del esquema. Ese valor es global: se quita con un ALTER DEFAULT
--    PRIVILEGES sin IN SCHEMA. Aplica a lo que cree el rol que corre las
--    migraciones (postgres en el SQL Editor de Supabase).
--    Consecuencia: toda función nueva necesita su propio
--    «grant execute ... to authenticated» (las políticas que la llamen lo exigen).
-- -----------------------------------------------------------------------------

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges revoke execute on functions from public;
