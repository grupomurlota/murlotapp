-- =============================================================================
-- MurlotApp · 0012 · Cuentas protegidas (RF-ACC-02, RF-ACC-03, RF-ACC-05)
--
-- Las tablas aplican las mismas reglas que guardar_membresias() (0011), también en cambios directos:
-- 1. admin_app siempre es de toda la red.
-- 2. Roles, nombre y baja de una cuenta: puedo_administrar_cuenta(). Un rol reservado (direccion,
--    administracion, admin_app) solo lo da o quita Dirección. Nadie cambia su propia cuenta.
-- 3. El correo no se cambia desde la app.
-- 4. Un cambio en una cuenta reservada se confirma al final: quien lo hizo debe seguir teniendo
--    direccion y admin_app de red sin fecha de fin. Así siempre queda alguien que administre.
--
-- Sin sesión (SQL Editor y llave de servicio) los disparadores no intervienen.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. admin_app es de toda la red
--    Va primero: si alguna fila no cumple, aunque ya haya terminado, la migración se detiene aquí.
--    Para verlas: select * from public.membresias where rol = 'admin_app' and centro_id is not null;
-- -----------------------------------------------------------------------------

alter table public.membresias
  add constraint membresias_admin_app_red check (rol <> 'admin_app' or centro_id is null);

create or replace function public.es_admin_app()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol_de_red(array['admin_app']::public.rol_app[]);
$$;

-- -----------------------------------------------------------------------------
-- 2. Quién cambia roles y personas
--    Las políticas membresias_crear, _editar y _borrar (0001) ya usan puedo_administrar_membresia().
-- -----------------------------------------------------------------------------

-- ¿Puedo crear, editar o quitar una membresía de esa persona con ese rol?
create or replace function public.puedo_administrar_membresia(persona uuid, rol public.rol_app)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.puedo_administrar_cuenta(persona)
    and (
      rol not in ('direccion', 'administracion', 'admin_app')
      or public.tengo_rol_de_red(array['direccion']::public.rol_app[])
    );
$$;

drop policy personas_editar on public.personas;
create policy personas_editar on public.personas
  for update to authenticated
  using (public.puedo_administrar_cuenta(id))
  with check (public.puedo_administrar_cuenta(id));

-- -----------------------------------------------------------------------------
-- 3. El correo y el id de una persona no se cambian desde la app: son los de su cuenta de acceso
-- -----------------------------------------------------------------------------

create function public.proteger_persona()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and (new.correo is distinct from old.correo or new.id is distinct from old.id) then
    raise exception 'El correo de una persona no se cambia desde la app.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger personas_proteger before update on public.personas
  for each row execute function public.proteger_persona();

-- -----------------------------------------------------------------------------
-- 4. Confirmar los cambios en cuentas reservadas
-- -----------------------------------------------------------------------------

-- Turno para cambiar roles, antes de tocar las filas: mismo candado y mismo orden que
-- guardar_membresias(), para que un cambio directo y uno de la app no se esperen entre sí.
create function public.tomar_turno_de_cuentas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and public.es_admin_app() then
    perform pg_advisory_xact_lock(hashtextextended('murlotapp.cuentas', 0));
  end if;
  return null;
end;
$$;

create trigger membresias_turno before insert or update or delete on public.membresias
  for each statement execute function public.tomar_turno_de_cuentas();

-- Corre después del cambio y lo ve ya hecho. Debe ser volatile (lo normal en un disparador): así cada
-- consulta posterior al candado lee lo último que guardaron los demás.
create function public.revisar_cuenta_reservada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_reservados constant public.rol_app[] := array['direccion', 'administracion', 'admin_app'];
  v_reservada boolean := false;
begin
  if auth.uid() is null then
    return null;
  end if;

  if tg_table_name = 'personas' then
    v_reservada := public.cuenta_reservada(new.id);
  else
    if tg_op in ('UPDATE', 'DELETE') then
      v_reservada := old.rol = any (c_reservados) or public.cuenta_reservada(old.persona_id);
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      v_reservada := v_reservada or new.rol = any (c_reservados) or public.cuenta_reservada(new.persona_id);
    end if;
  end if;
  if not v_reservada then
    return null;
  end if;

  -- Uno a la vez: si dos personas se quitan el acceso entre sí, la segunda ya no pasa.
  perform pg_advisory_xact_lock(hashtextextended('murlotapp.cuentas', 0));

  if not public.es_admin_app() or 2 <> (
    select count(distinct m.rol)
      from public.membresias m
     where m.persona_id = auth.uid()
       and m.rol in ('direccion', 'admin_app')
       and m.centro_id is null
       and m.desde <= public.hoy_mx()
       and m.hasta is null
  ) then
    raise exception 'Esta cuenta solo la cambia quien tiene Dirección y Administrador de la app de toda la red, sin fecha de fin.'
      using errcode = '42501';
  end if;

  -- Primero la persona cambia su contraseña temporal; luego recibe el rol reservado. El alta no se
  -- detiene aquí: marca la contraseña después de dar los roles.
  if tg_table_name = 'membresias' and tg_op in ('INSERT', 'UPDATE') then
    if new.rol = any (c_reservados)
       and (new.hasta is null or new.hasta >= public.hoy_mx())
       and exists (select 1 from public.contrasenas_temporales t where t.persona_id = new.persona_id) then
      raise exception 'Primero debe cambiar su contraseña temporal.' using errcode = 'MU012';
    end if;
  end if;

  return null;
end;
$$;

create trigger personas_reservadas after update on public.personas
  for each row execute function public.revisar_cuenta_reservada();
create trigger membresias_reservadas after insert or update or delete on public.membresias
  for each row execute function public.revisar_cuenta_reservada();

-- -----------------------------------------------------------------------------
-- 5. Permisos. es_admin_app() y puedo_administrar_membresia() conservan los de 0001 y 0009. Las
--    funciones de disparador no se dan a nadie.
-- -----------------------------------------------------------------------------

revoke all on function public.proteger_persona() from public, anon, authenticated;
revoke all on function public.tomar_turno_de_cuentas() from public, anon, authenticated;
revoke all on function public.revisar_cuenta_reservada() from public, anon, authenticated;
