-- =============================================================================
-- MurlotApp · 0003_cuentas.sql
-- Cambio obligatorio de contraseña en el primer acceso (RF-ACC, docs/07 §4).
--
-- 1. Quien administra marca la cuenta con public.exigir_cambio_de_contrasena()
--    (desde el SQL Editor o, en el bloque 4, desde la Edge Function con la llave
--    de servicio). La función pone must_change_password en app_metadata y guarda
--    una huella de la contraseña temporal vigente.
-- 2. La persona cambia su contraseña con supabase.auth.updateUser({ password }).
-- 3. La app llama a public.marcar_contrasena_cambiada(), que quita la marca
--    SOLO de la cuenta de quien la llama y SOLO si la contraseña ya no es la
--    temporal (la pantalla no es la única barrera), y luego refresca la sesión
--    (refreshSession) para recibir el JWT sin la marca.
--
-- El mínimo de 10 caracteres se exige también en Supabase Auth
-- (Authentication → Providers → Email → Minimum password length): ver APLICAR.md.
-- =============================================================================

-- Huella (md5 del hash guardado por Supabase Auth, nunca la contraseña) de la
-- contraseña temporal de cada cuenta marcada. Solo la leen las dos funciones de
-- abajo: RLS activo, sin políticas y sin permisos para anon ni authenticated.
create table public.contrasenas_temporales (
  persona_id  uuid primary key references auth.users (id) on delete cascade,
  huella      text not null,
  creado_en   timestamptz not null default now()
);

comment on table public.contrasenas_temporales is
  'Huella de la contraseña temporal de cada cuenta que debe cambiarla. Uso interno de marcar_contrasena_cambiada(); nadie la lee desde la app.';

alter table public.contrasenas_temporales enable row level security;
revoke all on table public.contrasenas_temporales from public, anon, authenticated;
grant all on table public.contrasenas_temporales to service_role;

-- Marca una cuenta para que cambie su contraseña en el siguiente acceso.
-- Se llama después de crear la cuenta (o de ponerle otra contraseña temporal).
create or replace function public.exigir_cambio_de_contrasena(usuario uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from auth.users where id = usuario) then
    raise exception 'No existe la cuenta %.', usuario using errcode = 'P0002';
  end if;

  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"must_change_password": true}'::jsonb
   where id = usuario;

  insert into public.contrasenas_temporales (persona_id, huella)
  select u.id, md5(coalesce(u.encrypted_password, ''))
  from auth.users u
  where u.id = usuario
  on conflict (persona_id) do update set huella = excluded.huella, creado_en = now();
end;
$$;

-- Solo quien administra con la llave de servicio (o el SQL Editor). Nunca la app.
revoke all on function public.exigir_cambio_de_contrasena(uuid) from public, anon, authenticated;
grant execute on function public.exigir_cambio_de_contrasena(uuid) to service_role;

create or replace function public.marcar_contrasena_cambiada()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_huella text;
begin
  if v_uid is null then
    raise exception 'Necesitas iniciar sesión para cambiar tu contraseña.'
      using errcode = '42501';
  end if;

  select t.huella into v_huella
  from public.contrasenas_temporales t
  where t.persona_id = v_uid;

  -- SUPUESTO: si la marca se puso a mano (sin exigir_cambio_de_contrasena) no
  -- hay huella con qué comparar y se acepta. APLICAR.md siempre usa la función.
  if v_huella is not null and exists (
    select 1 from auth.users u
    where u.id = v_uid
      and md5(coalesce(u.encrypted_password, '')) = v_huella
  ) then
    raise exception 'Tu contraseña sigue siendo la temporal. Primero guarda una nueva.'
      using errcode = 'MU001';
  end if;

  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'must_change_password'
   where id = v_uid;

  delete from public.contrasenas_temporales where persona_id = v_uid;
end;
$$;

revoke all on function public.marcar_contrasena_cambiada() from public, anon;
grant execute on function public.marcar_contrasena_cambiada() to authenticated;
