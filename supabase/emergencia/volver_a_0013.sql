-- =============================================================================
-- MurlotApp · Emergencia · Volver a la pausa por contraseña temporal (0013)
--
-- Deshace regresar_0013.sql: las funciones de roles y cuenta_habilitada() quedan como en 0013. No está
-- en migrations/: no se aplica sola. Se pega completo en el SQL Editor. Se puede aplicar más de una vez.
-- =============================================================================

begin;

-- Si falta 0013 se detiene aquí, sin cambiar nada.
do $$
begin
  if to_regprocedure('public.exigir_envio(uuid, text)') is null then
    raise exception 'Falta aplicar 0013_envios_en_pausa.sql. No se cambió nada.';
  end if;
end;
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
    and p.activa
    and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
    and not exists (select 1 from auth.users u where u.id = p.id and u.raw_app_meta_data ->> 'must_change_password' = 'true');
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
      and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
      and not exists (select 1 from auth.users u where u.id = p.id and u.raw_app_meta_data ->> 'must_change_password' = 'true')
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.rol = any (roles)
  );
$$;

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
      and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
      and not exists (select 1 from auth.users u where u.id = p.id and u.raw_app_meta_data ->> 'must_change_password' = 'true')
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.centro_id is null
      and public.es_rol_de_red(m.rol)
      and m.rol = any (roles)
  );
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
      and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
      and not exists (select 1 from auth.users u where u.id = p.id and u.raw_app_meta_data ->> 'must_change_password' = 'true')
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.rol not in ('cliente_admin', 'cliente_usuario', 'agente')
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
      and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
      and not exists (select 1 from auth.users u where u.id = p.id and u.raw_app_meta_data ->> 'must_change_password' = 'true')
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.rol = any (roles)
      and (m.centro_id = centro or (m.centro_id is null and public.es_rol_de_red(m.rol)))
  );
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
      and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
      and not exists (select 1 from auth.users u where u.id = p.id and u.raw_app_meta_data ->> 'must_change_password' = 'true')
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.organizacion_id = organizacion
  );
$$;

create or replace function public.cuenta_habilitada()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.estado_de_cuenta((select auth.uid())) = 'activa';
$$;

commit;
