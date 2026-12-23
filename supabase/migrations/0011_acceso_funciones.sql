-- =============================================================================
-- MurlotApp · 0011 · Estado de acceso y guardado completo de roles
-- (RF-ACC-02, RF-ACC-03, RF-ACC-05)
--
-- 1. Quién administra a quién: cuenta_reservada() y puedo_administrar_cuenta().
-- 2. En qué estado está una cuenta: estado_de_cuenta() y mi_estado_de_acceso().
-- 3. guardar_membresias(): todos los cambios de roles de una persona en un solo paso.
--
-- Solo agrega funciones: no cambia datos, tablas ni políticas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Quién administra a quién
-- -----------------------------------------------------------------------------

-- Cuenta reservada: tiene un rol reservado (direccion, administracion o admin_app) sin terminar.
-- También cuenta el que empieza después. Uso interno.
create function public.cuenta_reservada(persona uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.membresias m
     where m.persona_id = persona
       and m.rol in ('direccion', 'administracion', 'admin_app')
       and (m.hasta is null or m.hasta >= public.hoy_mx())
  );
$$;

-- ¿Puedo cambiar los roles, la contraseña o el acceso de esa persona?
--   - Solo admin_app, y nunca su propia cuenta.
--   - Una cuenta reservada, solo quien tiene direccion y admin_app de red sin fecha de fin: quien
--     administra por un tiempo no cambia a quien administra siempre.
-- Sin persona responde que no.
create function public.puedo_administrar_cuenta(persona uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select persona is not null
    and public.es_admin_app()
    and persona is distinct from (select auth.uid())
    and (
      not public.cuenta_reservada(persona)
      or 2 = (
        select count(distinct m.rol)
          from public.membresias m
         where m.persona_id = (select auth.uid())
           and m.rol in ('direccion', 'admin_app')
           and m.centro_id is null
           and m.desde <= public.hoy_mx()
           and m.hasta is null
      )
    );
$$;

-- -----------------------------------------------------------------------------
-- 2. Estado de la cuenta
-- -----------------------------------------------------------------------------

-- 'sin_persona', 'desactivada', 'contrasena_temporal' o 'activa': el primero que se cumpla.
-- La contraseña es temporal si hay huella (0003) o si la marca se puso a mano. Uso interno.
create function public.estado_de_cuenta(persona uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
               when not p.activa then 'desactivada'
               when u.raw_app_meta_data ->> 'must_change_password' = 'true'
                 or exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id)
                 then 'contrasena_temporal'
               else 'activa'
             end
        from public.personas p
        join auth.users u on u.id = p.id
       where p.id = persona
    ),
    'sin_persona'
  );
$$;

-- Estado de la cuenta de quien llama. La contraseña temporal vence a los 7 días de ponerla.
-- SUPUESTO: una marca puesta a mano no tiene fecha, así que no vence.
-- segundo_paso queda listo para cuando se pida verificación en dos pasos.
create function public.mi_estado_de_acceso()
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
    ) as vence_en
  ) v;
$$;

-- -----------------------------------------------------------------------------
-- 3. Guardar los roles de una persona
-- -----------------------------------------------------------------------------

-- Deja a la persona con los roles internos de «membresias»: agrega los que faltan y termina los que
-- sobran, todo o nada. Ambas listas son de {rol, centro_id}. «mostradas» son los roles que la pantalla
-- tenía al empezar a editar: si ya no son los vigentes, no cambia nada.
--
-- No toca las membresías de cliente, de agente ni las ligadas a una organización.
-- security invoker: las políticas de membresias (0001) también revisan cada cambio.
create function public.guardar_membresias(persona uuid, membresias jsonb, mostradas jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- Los mismos diez de ROLES_INTERNOS (supabase/functions/_shared/usuarios.ts).
  c_internos constant text[] := array[
    'direccion', 'mvz', 'responsable_centro', 'campo', 'logistica', 'compras',
    'comercial', 'administracion', 'formacion', 'admin_app'
  ];
  v_ayer date := public.hoy_mx() - 1;
  v_actuales uuid[]; -- membresías internas sin terminar
  v_sobran uuid[];   -- de esas, las que se terminan
  v_nuevas jsonb;    -- {rol, centro_id} que se agregan
  v_cambiadas integer;
begin
  -- Cada elemento trae rol y centro_id; centro_id nulo = toda la red, pero la clave debe venir.
  if mostradas is null or jsonb_typeof(mostradas) <> 'array' or exists (
    select 1
      from jsonb_array_elements(mostradas) as e
     where jsonb_typeof(e) <> 'object' or not e ?& array['rol', 'centro_id']
  ) then
    raise exception 'Actualiza la app para cambiar roles.' using errcode = 'MU010';
  end if;

  if membresias is null or jsonb_typeof(membresias) <> 'array' or jsonb_array_length(membresias) = 0 then
    raise exception 'Elige al menos un rol.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_array_elements(membresias) as e
     where jsonb_typeof(e) <> 'object' or not e ? 'centro_id' or e ->> 'rol' is null
  ) then
    raise exception 'Hay un rol que no existe o está repetido.' using errcode = '22023';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(membresias) as x(rol text, centro_id uuid)
     group by x.rol, x.centro_id
    having count(*) > 1 or x.rol <> all (c_internos)
  ) then
    raise exception 'Hay un rol que no existe o está repetido.' using errcode = '22023';
  end if;

  if not public.puedo_administrar_cuenta(persona) then
    raise exception 'No puedes cambiar los roles de esta cuenta.' using errcode = '42501';
  end if;

  -- Los cambios de roles van uno a la vez: el segundo ya ve lo que guardó el primero.
  perform pg_advisory_xact_lock(hashtextextended('murlotapp.cuentas', 0));

  -- Mientras esperaba su turno pudo cambiar quién administra: se revisa otra vez.
  if not public.puedo_administrar_cuenta(persona) then
    raise exception 'No puedes cambiar los roles de esta cuenta.' using errcode = '42501';
  end if;

  select coalesce(array_agg(m.id), '{}')
    into v_actuales
    from public.membresias m
   where m.persona_id = persona
     and m.organizacion_id is null
     and m.rol::text = any (c_internos)
     and (m.hasta is null or m.hasta > v_ayer);

  -- ¿La pantalla mostraba lo que hay? Se comparan en los dos sentidos, sin contar copias.
  if exists (
    with vigentes as (
      select m.rol::text as rol, m.centro_id from public.membresias m where m.id = any (v_actuales)
    ), vistas as (
      select x.rol, x.centro_id from jsonb_to_recordset(mostradas) as x(rol text, centro_id uuid)
    )
    (select * from vigentes except select * from vistas)
    union all
    (select * from vistas except select * from vigentes)
  ) then
    raise exception 'Los roles de esta persona cambiaron. Actualiza la lista y vuelve a intentarlo.'
      using errcode = 'MU011';
  end if;

  select coalesce(jsonb_agg(to_jsonb(n)), '[]')
    into v_nuevas
    from (
      select x.rol, x.centro_id from jsonb_to_recordset(membresias) as x(rol text, centro_id uuid)
      except
      select m.rol::text, m.centro_id from public.membresias m where m.id = any (v_actuales)
    ) n;

  -- Sobran los roles que ya no están en la lista y las copias. Una copia sobra solo si otra membresía
  -- del mismo rol y centro cubre todo lo que le queda, de hoy en adelante; así, dos periodos seguidos
  -- se conservan. Si dos cubren lo mismo, queda la que se creó primero.
  with actuales as (
    select m.id, m.rol, m.centro_id, m.creado_en,
           greatest(m.desde, v_ayer + 1) as inicio,
           coalesce(m.hasta, 'infinity'::date) as fin
      from public.membresias m
     where m.id = any (v_actuales)
  )
  select coalesce(array_agg(a.id), '{}')
    into v_sobran
    from actuales a
   where not exists (
           select 1
             from jsonb_to_recordset(membresias) as x(rol text, centro_id uuid)
            where x.rol = a.rol::text
              and x.centro_id is not distinct from a.centro_id
         )
      or exists (
           select 1
             from actuales otra
            where otra.id <> a.id
              and otra.rol = a.rol
              and otra.centro_id is not distinct from a.centro_id
              and otra.inicio <= a.inicio
              and otra.fin >= a.fin
              and (
                (otra.inicio, otra.fin) <> (a.inicio, a.fin)
                or (otra.creado_en, otra.id) < (a.creado_en, a.id)
              )
         );

  -- Los roles reservados, admin_app incluido, solo los da o quita Dirección.
  if exists (
    select 1
      from (
        select x.rol::public.rol_app as rol from jsonb_to_recordset(v_nuevas) as x(rol text)
        union
        select m.rol from public.membresias m where m.id = any (v_sobran)
      ) c
     where not public.puedo_administrar_membresia(persona, c.rol)
        or (
          c.rol in ('direccion', 'administracion', 'admin_app')
          and not public.tengo_rol_de_red(array['direccion']::public.rol_app[])
        )
  ) then
    raise exception 'No puedes dar ni quitar uno de esos roles.' using errcode = '42501';
  end if;

  insert into public.membresias (persona_id, rol, centro_id)
  select persona, x.rol, x.centro_id
    from jsonb_to_recordset(v_nuevas) as x(rol public.rol_app, centro_id uuid);

  -- Terminar no borra: la membresía queda en el historial con fecha de ayer.
  update public.membresias m
     set hasta = v_ayer,
         desde = least(m.desde, v_ayer)
   where m.id = any (v_sobran);
  get diagnostics v_cambiadas = row_count;
  if v_cambiadas <> cardinality(v_sobran) then
    raise exception 'No se pudo cambiar uno de los roles.' using errcode = '42501';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Permisos. cuenta_reservada() y estado_de_cuenta() no se dan a nadie: solo las llaman las
--    funciones security definer de este archivo.
-- -----------------------------------------------------------------------------

revoke all on function public.cuenta_reservada(uuid) from public, anon, authenticated;
revoke all on function public.puedo_administrar_cuenta(uuid) from public, anon, authenticated;
revoke all on function public.estado_de_cuenta(uuid) from public, anon, authenticated;
revoke all on function public.mi_estado_de_acceso() from public, anon, authenticated;
revoke all on function public.guardar_membresias(uuid, jsonb, jsonb) from public, anon, authenticated;

grant execute on function public.puedo_administrar_cuenta(uuid) to authenticated;
grant execute on function public.mi_estado_de_acceso() to authenticated;
grant execute on function public.guardar_membresias(uuid, jsonb, jsonb) to authenticated;
