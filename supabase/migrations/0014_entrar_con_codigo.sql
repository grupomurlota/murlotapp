-- =============================================================================
-- MurlotApp · 0014 · Entrar con código (RF-ACC-01, RF-ACC-08)
--
-- 1. Quien entra con un código enviado a su correo crea su contraseña aunque la temporal ya tenga
--    7 días o más.
--
-- Solo agrega una función y cambia dos: no cambia datos, tablas ni políticas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La sesión abierta con un código
-- -----------------------------------------------------------------------------

-- ¿La sesión de quien llama se abrió con un código a partir de ese momento? Lo lee de «amr», la lista
-- del token con cada forma de entrar y su hora en segundos. Si el token no la trae, o viene con otra
-- forma, responde false. Uso interno: no se da a nadie.
create function public.sesion_con_codigo(desde timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(bool_or(case when e ->> 'method' = 'otp' and jsonb_typeof(e -> 'timestamp') = 'number'
                               then to_timestamp((e ->> 'timestamp')::double precision) >= desde end), false)
    from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array'
                                   then auth.jwt() -> 'amr' else '[]'::jsonb end) e;
$$;
revoke all on function public.sesion_con_codigo(timestamptz) from public, anon, authenticated, service_role;

-- Quita la marca de la cuenta de quien llama (0003), en el mismo turno (0013). No se acepta si la
-- temporal ya venció, con el mismo límite que mi_estado_de_acceso(), salvo que la sesión se haya abierto
-- con un código después de ponerla; tampoco si hay marca sin huella con qué comparar.
create or replace function public.marcar_contrasena_cambiada()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_huella text;
  v_creado_en timestamptz;
  v_marca boolean;
  v_huella_actual text;
begin
  if v_uid is null then
    raise exception 'Necesitas iniciar sesión para cambiar tu contraseña.'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('murlotapp.cuentas', 0));

  select t.huella, t.creado_en into v_huella, v_creado_en
  from public.contrasenas_temporales t
  where t.persona_id = v_uid;

  select u.raw_app_meta_data ->> 'must_change_password' = 'true', md5(coalesce(u.encrypted_password, ''))
    into v_marca, v_huella_actual
  from auth.users u
  where u.id = v_uid;

  if (v_creado_en + interval '7 days' <= now() and not public.sesion_con_codigo(v_creado_en)) or (v_marca and v_huella is null) then
    raise exception 'Pide otra contraseña temporal a quien administra la app.' using errcode = 'MU002';
  end if;

  if v_huella_actual = v_huella then
    raise exception 'Tu contraseña sigue siendo la temporal. Primero guarda una nueva.'
      using errcode = 'MU001';
  end if;

  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'must_change_password'
   where id = v_uid;

  delete from public.contrasenas_temporales where persona_id = v_uid;
end;
$$;

-- Estado de la cuenta de quien llama (0011), con los mismos campos. La contraseña temporal vence a los
-- 7 días de ponerla; para una sesión abierta con un código después de ponerla no tiene vencimiento.
-- SUPUESTO (de 0011): una marca puesta a mano no tiene fecha, así que no vence.
create or replace function public.mi_estado_de_acceso()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'estado', public.estado_de_cuenta((select auth.uid())),
    'contrasena_vence_en', v.vence_en,
    'contrasena_vencida', coalesce(v.vence_en <= now(), false),
    'segundo_paso', 'no_requerido'
  )
  from (
    select (
      select t.creado_en + interval '7 days'
        from public.contrasenas_temporales t
       where t.persona_id = (select auth.uid())
         and not public.sesion_con_codigo(t.creado_en)
    ) as vence_en
  ) v;
$$;
