-- =============================================================================
-- MurlotApp · Emergencia · Quitar la pausa por contraseña temporal (0013)
--
-- Solo se usa si, después de aplicar 0013, la base trata como en pausa a personas cuya cuenta está
-- 'activa'. Para saberlo: supabase/APLICAR.md, sección 11.5. A quien tiene contraseña temporal no le
-- sirve: necesita cambiarla, o que le den otra.
--
-- No es una migración: no se aplica sola ni va en migrations/. Se pega completo en el SQL Editor.
--
-- Qué cambia: las funciones de roles y cuenta_habilitada() vuelven a revisar solo si la persona está
-- activa. Qué se queda como en 0013: las cuentas desactivadas siguen en pausa, los envíos siguen
-- revisando al autor y una temporal vencida se cambia pidiendo otra.
--
-- Ojo: la app que pregunta mi_estado_de_acceso() (0011) sigue pidiendo cambiar la contraseña temporal y
-- guarda los envíos hasta entonces. Este archivo solo quita la pausa de la base.
--
-- Se puede aplicar más de una vez. Para volver a la pausa: volver_a_0013.sql.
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

-- Primero las funciones de roles; al final, los envíos.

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
  select exists (select 1 from public.personas p where p.id = (select auth.uid()) and p.activa);
$$;

commit;
