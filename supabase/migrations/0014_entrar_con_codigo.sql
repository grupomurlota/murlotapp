-- =============================================================================
-- MurlotApp · 0014 · Entrar con código (RF-ACC-01, RF-ACC-08)
--
-- 1. Quien entra con un código enviado a su correo crea su contraseña aunque la temporal ya tenga
--    7 días o más.
-- 2. Tope de correos: diez al día por dirección. El servidor aparta un lugar antes de cada envío.
-- 3. Completa la huella de las cuentas marcadas que no la tienen y el correo de las personas que no
--    lo tienen escrito.
--
-- Agrega una tabla y dos funciones, y cambia dos funciones. No cambia políticas.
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

-- -----------------------------------------------------------------------------
-- 2. Tope de correos por dirección
-- -----------------------------------------------------------------------------

-- Cuántos correos se han apartado para cada dirección en cada día de México. Guarda la huella
-- (sha256) de la dirección en minúsculas y sin espacios, nunca la dirección. Cuenta por dirección y
-- no por cuenta: no lleva id de persona ni referencia a auth.users. Solo la usa apartar_correo():
-- RLS activo, sin políticas y sin permisos para nadie.
create table public.correos_por_dia (
  huella text not null,
  dia date not null,
  cuantos smallint not null default 1 check (cuantos between 1 and 10),
  actualizado_en timestamptz not null default now(),
  primary key (huella, dia));

comment on table public.correos_por_dia is
  'Correos apartados por día para cada dirección (huella sha256, nunca la dirección). Uso interno de apartar_correo(); nadie la lee desde la app.';

alter table public.correos_por_dia enable row level security;
revoke all on table public.correos_por_dia from public, anon, authenticated, service_role;

-- Aparta un lugar de los diez de hoy para esa dirección. true = se puede enviar; false = ya se
-- apartaron los diez. Mayúsculas y espacios de las orillas no cuentan. Cuenta lo apartado, se haya
-- enviado o no. De paso borra hasta 100 filas de hace más de 7 días, sin esperar a las que otra
-- llamada tenga ocupadas. Solo el servidor.
create function public.apartar_correo(correo text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_correo text := lower(btrim(correo));
  v_hoy date := public.hoy_mx();
begin
  if v_correo is null or v_correo = '' then
    raise exception 'Falta el correo.' using errcode = '22023';
  end if;
  delete from public.correos_por_dia c
   using (select x.huella, x.dia from public.correos_por_dia x where x.dia < v_hoy - 7 limit 100 for update skip locked) v
   where c.huella = v.huella and c.dia = v.dia;
  insert into public.correos_por_dia as c (huella, dia)
  values (encode(sha256(convert_to(v_correo, 'UTF8')), 'hex'), v_hoy)
  on conflict (huella, dia) do update set cuantos = c.cuantos + 1, actualizado_en = now()
   where c.cuantos < 10;
  return found;
end; $$;
revoke all on function public.apartar_correo(text) from public, anon, authenticated;
grant execute on function public.apartar_correo(text) to service_role;

-- -----------------------------------------------------------------------------
-- 3. Datos que faltan
-- -----------------------------------------------------------------------------

-- Cada cuenta marcada para cambiar su contraseña queda con huella, y con ella su fecha: la temporal
-- vence a los 7 días de hoy. Cada persona sin correo escrito queda con el de su cuenta, en minúsculas.
-- Quien ya tiene huella o correo no cambia.
-- Relleno: inicio
insert into public.contrasenas_temporales (persona_id, huella)
select u.id, md5(coalesce(u.encrypted_password, '')) from auth.users u
 where u.raw_app_meta_data ->> 'must_change_password' = 'true'
   and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = u.id);
update public.personas p set correo = lower(u.email)
  from auth.users u where u.id = p.id and p.correo is null and u.email is not null;
-- Relleno: fin
