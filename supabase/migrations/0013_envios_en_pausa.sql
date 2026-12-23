-- =============================================================================
-- MurlotApp · 0013 · Envíos y permisos según el estado de la cuenta (RF-ACC-02, RF-CEN-04, RF-CEN-14)
--
-- 1. Con contraseña temporal pendiente no se reconoce ningún rol, igual que con la cuenta desactivada.
-- 2. La temporal vence a los 7 días, también al cambiarla.
-- 3. Captura, caja chica y foto revisan la cuenta y al autor antes de guardar. Si algo no coincide
--    responden un error que la app reintenta: PT401 (HTTP 401) o 55P03 (HTTP 423 en Storage).
--
-- Si hay que quitar la pausa por contraseña temporal: supabase/emergencia/regresar_0013.sql; para
-- volver a ponerla: volver_a_0013.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Funciones de roles
--    Conservan firma, permisos y reglas de 0001 (puedo_ver_centro, de 0004). La contraseña temporal
--    se revisa aquí mismo, no con cuenta_habilitada(): se evalúan por fila y otra llamada las hace
--    lentas. Las condiciones son las de estado_de_cuenta() (0011): si cambian allá, cambian aquí.
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 2. Contraseña temporal
-- -----------------------------------------------------------------------------

-- Igual que en 0003, y además toma el turno de guardar_membresias() (0011) antes de escribir: poner una
-- contraseña temporal y dar un rol reservado van uno a la vez.
create or replace function public.exigir_cambio_de_contrasena(usuario uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('murlotapp.cuentas', 0));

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

-- Quita la marca de la cuenta de quien llama (0003), en el mismo turno. No se acepta si la temporal ya
-- venció, con el mismo límite que mi_estado_de_acceso(), ni si hay marca sin huella con qué comparar.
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

  if v_creado_en + interval '7 days' <= now() or (v_marca and v_huella is null) then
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

-- -----------------------------------------------------------------------------
-- 3. Quién puede enviar
-- -----------------------------------------------------------------------------

-- ¿La cuenta de quien llama está activa? Uso interno de exigir_envio(), que tampoco se da a nadie.
create function public.cuenta_habilitada()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.estado_de_cuenta((select auth.uid())) = 'activa';
$$;

-- Responde true o lanza un error con ese código: la app deja el envío pendiente y lo reintenta.
-- Sin autor (versiones anteriores de la app) se acepta. Sin sesión (SQL Editor y llave de servicio) no
-- interviene.
create function public.exigir_envio(autor uuid, codigo text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return true;
  end if;
  if autor <> auth.uid() then
    raise exception 'La sesión es de otra persona. Se envía cuando vuelva a entrar quien lo capturó.' using errcode = codigo;
  end if;
  if not public.cuenta_habilitada() then
    raise exception 'Tu acceso está en pausa. Se envía cuando se active.' using errcode = codigo;
  end if;
  return true;
end;
$$;

-- exigir_envio() con el autor de un objeto JSON ({"autor_id": …}): la captura y los metadatos de la foto.
-- Sin autor es que no venga, o que venga nulo o vacío. Uno que no se entiende espera, igual que el de
-- otra persona.
create function public.exigir_envio_de(datos jsonb, codigo text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_autor uuid := public.uuid_o_nulo(datos ->> 'autor_id');
begin
  if v_autor is null and datos ->> 'autor_id' <> '' then
    raise exception 'No se entiende quién capturó este envío.' using errcode = codigo;
  end if;
  return public.exigir_envio(v_autor, codigo);
end;
$$;

-- Captura: la función de 0006 queda como interna y la de siempre revisa antes de llamarla.
alter function public.enviar_captura(jsonb) rename to enviar_captura_interna;
comment on function public.enviar_captura_interna(jsonb) is
  'Guarda o fusiona una captura (0006). Solo la llama public.enviar_captura().';

create function public.enviar_captura(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_envio_de(p, 'PT401');
  return public.enviar_captura_interna(p);
end;
$$;

comment on function public.enviar_captura(jsonb) is
  'Envío idempotente de una captura (RF-CEN-04, RF-CEN-05). Reenviar lo mismo no duplica: responde sin_cambios.';

-- Caja chica. security definer: así nadie necesita permiso sobre exigir_envio().
create function finanzas.revisar_autor_de_caja()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.exigir_envio(new.creado_por, 'PT401');
  return new;
end;
$$;

-- Los disparadores corren en orden alfabético: este va antes de movimientos_caja_columnas_comunes, que
-- pone en creado_por a quien tiene la sesión.
create trigger movimientos_caja_autor before insert on finanzas.movimientos_caja
  for each row execute function finanzas.revisar_autor_de_caja();

-- Fotos. El case fija el orden: primero el bucket, luego la cuenta y al final el permiso.
drop policy evidencias_subir on storage.objects;
create policy evidencias_subir on storage.objects
  for insert to authenticated
  with check (
    case
      when bucket_id = 'evidencias' then
        public.exigir_envio_de(user_metadata, '55P03')
        and public.puedo_capturar_en_centro(public.centro_de_evidencia(name))
      else false
    end
  );

-- Igual que en 0006, y las fotos propias se ven solo con la cuenta activa. mi_persona_id() va en un
-- select para que se pregunte una vez por consulta, no por cada foto.
drop policy evidencias_ver on storage.objects;
create policy evidencias_ver on storage.objects
  for select to authenticated
  using (
    bucket_id = 'evidencias'
    and public.centro_de_evidencia(name) is not null
    and case
      when (storage.foldername(name))[2] = 'finanzas' then
        public.tengo_rol_en_centro(public.centro_de_evidencia(name), array['direccion', 'administracion']::public.rol_app[])
      else
        (owner = auth.uid() and (select public.mi_persona_id()) is not null) or public.puedo_ver_evidencia(name)
    end
  );

-- -----------------------------------------------------------------------------
-- 4. Permisos. Las funciones reemplazadas conservan los suyos.
-- -----------------------------------------------------------------------------

revoke all on function public.cuenta_habilitada() from public, anon, authenticated;
revoke all on function public.exigir_envio(uuid, text) from public, anon, authenticated;
revoke all on function public.exigir_envio_de(jsonb, text) from public, anon, authenticated;
revoke all on function public.enviar_captura_interna(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.enviar_captura(jsonb) from public, anon, authenticated;
revoke all on function finanzas.revisar_autor_de_caja() from public, anon, authenticated;

-- La usa la política evidencias_subir.
grant execute on function public.exigir_envio_de(jsonb, text) to authenticated;
grant execute on function public.enviar_captura(jsonb) to authenticated, service_role;
